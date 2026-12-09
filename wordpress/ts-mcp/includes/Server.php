<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * MCP over Streamable HTTP, stateless, JSON responses only (no SSE, no sessions), at
 * POST /wp-json/ts-mcp/v1/mcp. Anyone may call it: every tool is public information,
 * except submit_trader_application, which only sends the /join-us/ form for review.
 */
class Server {
	const NAMESPACE_ = 'ts-mcp/v1';
	const ROUTE      = '/mcp';

	const PROTOCOL_VERSIONS = array( '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05' );

	public static function register_routes(): void {
		register_rest_route(
			self::NAMESPACE_,
			self::ROUTE,
			array(
				array(
					'methods'             => 'POST',
					'callback'            => array( self::class, 'handle' ),
					'permission_callback' => '__return_true',
				),
				array(
					'methods'             => 'GET, DELETE',
					'callback'            => array( self::class, 'method_not_allowed' ),
					'permission_callback' => '__return_true',
				),
			)
		);
	}

	public static function method_not_allowed(): \WP_REST_Response {
		$res = new \WP_REST_Response( self::error( null, -32000, 'Method not allowed.' ), 405 );
		$res->header( 'Allow', 'POST' );
		return $res;
	}

	/** @param \WP_REST_Request $request */
	public static function handle( $request ): \WP_REST_Response {
		$body = $request->get_json_params();
		if ( null === $body || ! is_array( $body ) ) {
			return new \WP_REST_Response( self::error( null, -32700, 'Parse error: send a JSON-RPC message as JSON.' ), 400 );
		}

		$limited = self::rate_limit( $body );
		if ( $limited ) {
			$res = new \WP_REST_Response( self::error( self::single_id( $body ), -32029, $limited['message'] ), 429 );
			$res->header( 'Retry-After', (string) $limited['retry'] );
			return $res;
		}

		$is_batch = array_keys( $body ) === range( 0, count( $body ) - 1 );
		$messages = $is_batch ? $body : array( $body );
		$replies  = array();
		foreach ( $messages as $m ) {
			$reply = self::dispatch( $m );
			if ( null !== $reply ) {
				$replies[] = $reply;
			}
		}
		if ( ! $replies ) {
			return new \WP_REST_Response( null, 202 ); // Only notifications or responses: nothing to answer.
		}
		return new \WP_REST_Response( $is_batch ? $replies : $replies[0], 200 );
	}

	/** @param mixed $body @return array{message:string,retry:int}|null */
	private static function rate_limit( $body ): ?array {
		$ip    = RateLimit::client_ip();
		$retry = RateLimit::hit( 'ip', $ip, (int) Config::get( 'rate_per_minute' ), 60 );
		if ( null !== $retry ) {
			return array(
				'message' => 'Too many requests. Please wait a minute and try again.',
				'retry'   => $retry,
			);
		}
		$retry = RateLimit::hit( 'all', '*', (int) Config::get( 'rate_global_per_minute' ), 60 );
		if ( null !== $retry ) {
			return array(
				'message' => 'The service is busy. Please try again shortly.',
				'retry'   => $retry,
			);
		}
		if ( RateLimit::is_confirmed_application( $body ) ) {
			$retry = RateLimit::hit( 'app', $ip, (int) Config::get( 'applications_per_hour' ), HOUR_IN_SECONDS );
			if ( null === $retry ) {
				$retry = RateLimit::hit( 'appday', '*', (int) Config::get( 'applications_per_day' ), DAY_IN_SECONDS );
			}
			if ( null !== $retry ) {
				return array(
					'message' => 'Too many applications sent. Please try again later or apply at ' . Catalog::urls()['joinUs'],
					'retry'   => $retry,
				);
			}
		}
		return null;
	}

	/**
	 * Handles one JSON-RPC message. Returns the reply, or null for notifications and responses.
	 *
	 * @param mixed $m
	 * @return array<string,mixed>|null
	 */
	public static function dispatch( $m ): ?array {
		if ( ! is_array( $m ) || '2.0' !== ( $m['jsonrpc'] ?? null ) ) {
			return self::error( null, -32600, 'Invalid Request.' );
		}
		$has_id = array_key_exists( 'id', $m );
		$id     = $has_id ? $m['id'] : null;
		if ( ! isset( $m['method'] ) || ! is_string( $m['method'] ) ) {
			return $has_id && ( isset( $m['result'] ) || isset( $m['error'] ) ) ? null : self::error( $id, -32600, 'Invalid Request.' );
		}
		if ( ! $has_id ) {
			return null; // Notification, e.g. notifications/initialized.
		}
		$params = isset( $m['params'] ) && is_array( $m['params'] ) ? $m['params'] : array();

		switch ( $m['method'] ) {
			case 'initialize':
				$asked   = is_string( $params['protocolVersion'] ?? null ) ? $params['protocolVersion'] : '';
				$version = in_array( $asked, self::PROTOCOL_VERSIONS, true ) ? $asked : self::PROTOCOL_VERSIONS[0];
				return self::result(
					$id,
					array(
						'protocolVersion' => $version,
						'capabilities'    => array( 'tools' => array( 'listChanged' => false ) ),
						'serverInfo'      => array(
							'name'    => 'trusted-services',
							'title'   => 'Trusted Services',
							'version' => TS_MCP_PLUGIN_VERSION,
						),
						'instructions'    => (string) ( Catalog::tool_definitions()['instructions'] ?? '' ),
					)
				);
			case 'ping':
				return self::result( $id, new \stdClass() );
			case 'tools/list':
				return self::result( $id, array( 'tools' => array_map( array( self::class, 'wire_definition' ), Tools::definitions() ) ) );
			case 'tools/call':
				return self::call_tool( $id, $params );
			case 'resources/list':
				return self::result( $id, array( 'resources' => array() ) );
			case 'prompts/list':
				return self::result( $id, array( 'prompts' => array() ) );
			default:
				return self::error( $id, -32601, 'Method not found.' );
		}
	}

	/** @param mixed $id @param array<string,mixed> $params @return array<string,mixed> */
	private static function call_tool( $id, array $params ): array {
		$name = is_string( $params['name'] ?? null ) ? $params['name'] : '';
		$def  = Tools::definition( $name );
		if ( ! $def ) {
			return self::error( $id, -32602, 'Unknown tool: ' . $name );
		}
		list( $args, $problems ) = Schema::validate( $params['arguments'] ?? array(), (array) ( $def['inputSchema'] ?? array() ) );
		if ( $problems ) {
			if ( 'submit_trader_application' === $name ) {
				// Same answer as the Node server: ask the trader for what's missing.
				$data = array(
					'status'   => 'needs_input',
					'message'  => 'Some answers are missing or not valid. Ask the trader for these, one at a time.',
					'problems' => $problems,
				);
				return self::result( $id, self::tool_result( $data ) );
			}
			$lines = array_map(
				function ( $p ) {
					return ( '' !== $p['field'] ? $p['field'] . ': ' : '' ) . $p['message'];
				},
				$problems
			);
			return self::result(
				$id,
				array(
					'content' => array(
						array(
							'type' => 'text',
							'text' => 'Invalid arguments for ' . $name . ': ' . implode( ' ', $lines ),
						),
					),
					'isError' => true,
				)
			);
		}
		try {
			$data = Tools::call( $name, $args );
		} catch ( \Throwable $e ) {
			if ( function_exists( 'error_log' ) ) {
				error_log( 'ts-mcp tool ' . $name . ' failed: ' . $e->getMessage() ); // phpcs:ignore
			}
			return self::result(
				$id,
				array(
					'content' => array(
						array(
							'type' => 'text',
							'text' => 'Something went wrong. Please try again, or use https://trusted-services.co.uk directly.',
						),
					),
					'isError' => true,
				)
			);
		}
		return self::result( $id, self::tool_result( $data ) );
	}

	/** @param array<string,mixed> $data @return array<string,mixed> */
	private static function tool_result( array $data ): array {
		return array(
			'content'           => array(
				array(
					'type' => 'text',
					'text' => (string) wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ),
				),
			),
			'structuredContent' => $data,
		);
	}

	/** JSON objects that must stay objects even when empty. @param array<string,mixed> $def @return array<string,mixed> */
	public static function wire_definition( array $def ): array {
		foreach ( array( 'inputSchema', 'outputSchema' ) as $k ) {
			if ( isset( $def[ $k ] ) ) {
				unset( $def[ $k ]['$schema'] );
				if ( isset( $def[ $k ]['properties'] ) && array() === $def[ $k ]['properties'] ) {
					$def[ $k ]['properties'] = new \stdClass();
				}
			}
		}
		return $def;
	}

	/** @param mixed $id @param mixed $result @return array<string,mixed> */
	private static function result( $id, $result ): array {
		return array(
			'jsonrpc' => '2.0',
			'id'      => $id,
			'result'  => $result,
		);
	}

	/** @param mixed $id @return array<string,mixed> */
	private static function error( $id, int $code, string $message ): array {
		return array(
			'jsonrpc' => '2.0',
			'id'      => $id,
			'error'   => array(
				'code'    => $code,
				'message' => $message,
			),
		);
	}

	/** @param mixed $body @return mixed */
	private static function single_id( $body ) {
		return is_array( $body ) && isset( $body['jsonrpc'] ) && array_key_exists( 'id', $body ) ? $body['id'] : null;
	}
}
