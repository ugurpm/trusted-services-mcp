<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Fixed-window rate limits stored in transients (or the object cache when the site has one).
 * Not perfectly atomic under heavy concurrency, which is fine for abuse protection.
 */
class RateLimit {
	/**
	 * Counts one hit. Returns null when allowed, or the seconds until the window resets when over the limit.
	 */
	public static function hit( string $bucket, string $key, int $limit, int $window_seconds ): ?int {
		if ( $limit <= 0 ) {
			return null;
		}
		$now        = time();
		$window     = (int) floor( $now / $window_seconds );
		$transient  = 'ts_mcp_rl_' . $bucket . '_' . md5( $key ) . '_' . $window;
		$count      = (int) get_transient( $transient ) + 1;
		set_transient( $transient, $count, $window_seconds * 2 );
		if ( $count > $limit ) {
			return max( 1, ( $window + 1 ) * $window_seconds - $now );
		}
		return null;
	}

	/** The client's IP: REMOTE_ADDR, or the configured proxy header (e.g. HTTP_CF_CONNECTING_IP) when set. */
	public static function client_ip(): string {
		$header = (string) Config::get( 'client_ip_header' );
		$ip     = '';
		if ( '' !== $header && ! empty( $_SERVER[ $header ] ) ) {
			$ip = trim( explode( ',', (string) $_SERVER[ $header ] )[0] ); // phpcs:ignore
		}
		if ( '' === $ip || ! filter_var( $ip, FILTER_VALIDATE_IP ) ) {
			$ip = isset( $_SERVER['REMOTE_ADDR'] ) ? (string) $_SERVER['REMOTE_ADDR'] : 'unknown'; // phpcs:ignore
		}
		return (string) apply_filters( 'ts_mcp_client_ip', $ip );
	}

	/** Whether a JSON-RPC message (or batch) contains a confirmed, sending trader application. @param mixed $body */
	public static function is_confirmed_application( $body ): bool {
		$messages = is_array( $body ) && array_keys( $body ) === range( 0, count( $body ) - 1 ) ? $body : array( $body );
		foreach ( $messages as $m ) {
			if ( is_array( $m )
				&& 'tools/call' === ( $m['method'] ?? null )
				&& 'submit_trader_application' === ( $m['params']['name'] ?? null )
				&& true === ( $m['params']['arguments']['confirmed'] ?? null ) ) {
				return true;
			}
		}
		return false;
	}
}
