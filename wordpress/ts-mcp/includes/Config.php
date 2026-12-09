<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Settings, from wp-config.php constants. Every value can also be changed with the ts_mcp_config filter.
 * The application mode can also be set in wp-admin (Settings > Trusted Services MCP); a constant wins over it.
 *
 *   define( 'TS_MCP_APPLICATION_MODE', 'live' );        // off | dry-run (default) | live
 *   define( 'TS_MCP_RATE_LIMIT_PER_MINUTE', 60 );        // per client IP, 0 = off
 *   define( 'TS_MCP_RATE_LIMIT_GLOBAL_PER_MINUTE', 600 );// all clients together, 0 = off
 *   define( 'TS_MCP_APPLICATIONS_PER_HOUR', 5 );         // sent applications per client IP, 0 = off
 *   define( 'TS_MCP_APPLICATIONS_PER_DAY', 50 );         // sent applications from all clients, 0 = off
 *   define( 'TS_MCP_CLIENT_IP_HEADER', 'HTTP_CF_CONNECTING_IP' ); // only behind a proxy that sets it
 *   define( 'TS_MCP_FIX_SPOT_ENDPOINT', true );          // see Spot::correct_spot_response()
 */
class Config {
	const MODES       = array( 'off', 'dry-run', 'live' );
	const MODE_OPTION = 'ts_mcp_application_mode';

	/** @var array<string,mixed>|null */
	private static $cache = null;

	/** @return array<string,mixed> */
	public static function all(): array {
		if ( null === self::$cache ) {
			$mode = self::constant( 'TS_MCP_APPLICATION_MODE', self::stored_mode() );
			if ( ! in_array( $mode, self::MODES, true ) ) {
				$mode = 'dry-run';
			}
			$config = array(
				'application_mode'          => $mode,
				'rate_per_minute'           => self::int( 'TS_MCP_RATE_LIMIT_PER_MINUTE', 60 ),
				'rate_global_per_minute'    => self::int( 'TS_MCP_RATE_LIMIT_GLOBAL_PER_MINUTE', 600 ),
				'applications_per_hour'     => self::int( 'TS_MCP_APPLICATIONS_PER_HOUR', 5 ),
				'applications_per_day'      => self::int( 'TS_MCP_APPLICATIONS_PER_DAY', 50 ),
				'client_ip_header'          => (string) self::constant( 'TS_MCP_CLIENT_IP_HEADER', '' ),
				'fix_spot_endpoint'         => (bool) self::constant( 'TS_MCP_FIX_SPOT_ENDPOINT', true ),
				'postcodes_api'             => (string) self::constant( 'TS_MCP_POSTCODES_API', 'https://api.postcodes.io' ),
			);
			self::$cache = (array) apply_filters( 'ts_mcp_config', $config );
		}
		return self::$cache;
	}

	/** @return mixed */
	public static function get( string $key ) {
		$all = self::all();
		return isset( $all[ $key ] ) ? $all[ $key ] : null;
	}

	/** For tests. */
	public static function reset(): void {
		self::$cache = null;
	}

	/** The mode saved on the settings page, or dry-run. */
	public static function stored_mode(): string {
		$mode = function_exists( 'get_option' ) ? get_option( self::MODE_OPTION, 'dry-run' ) : 'dry-run';
		return in_array( $mode, self::MODES, true ) ? (string) $mode : 'dry-run';
	}

	/** @param mixed $fallback @return mixed */
	private static function constant( string $name, $fallback ) {
		return defined( $name ) ? constant( $name ) : $fallback;
	}

	private static function int( string $name, int $fallback ): int {
		$v = self::constant( $name, $fallback );
		return is_numeric( $v ) && (int) $v >= 0 ? (int) $v : $fallback;
	}
}
