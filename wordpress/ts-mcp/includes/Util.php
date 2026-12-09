<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Small helpers, ported from src/data/types.ts and src/tools/resolveTrade.ts. */
class Util {
	public static function slugify( string $input ): string {
		$s = strtolower( trim( $input ) );
		$s = str_replace( '&', ' and ', $s );
		$s = (string) preg_replace( '/[^a-z0-9]+/', '-', $s );
		return trim( $s, '-' );
	}

	/** Like slugify, but drops "and" so "Painter & decorator" and "painter-decorator" compare equal. */
	public static function match_key( string $input ): string {
		$words = array_filter(
			explode( '-', self::slugify( $input ) ),
			function ( $w ) {
				return '' !== $w && 'and' !== $w;
			}
		);
		return implode( '-', $words );
	}

	public static function edit_distance( string $a, string $b ): int {
		return levenshtein( $a, $b );
	}

	/** Lower-case, collapse spaces/dashes/underscores. Same as norm() in src/data/districts.ts. */
	public static function norm( string $s ): string {
		$s = strtolower( (string) preg_replace( '/[-_]+/', ' ', $s ) );
		return trim( (string) preg_replace( '/\s+/', ' ', $s ) );
	}

	/** Add query parameters and a #fragment to a URL. */
	public static function url( string $base, array $params = array(), string $fragment = '' ): string {
		$base  = (string) preg_replace( '/#.*$/', '', $base );
		$parts = explode( '?', $base, 2 );
		$query = array();
		if ( isset( $parts[1] ) ) {
			parse_str( $parts[1], $query );
		}
		foreach ( $params as $k => $v ) {
			$query[ $k ] = $v;
		}
		$url = $parts[0] . ( $query ? '?' . http_build_query( $query, '', '&', PHP_QUERY_RFC3986 ) : '' );
		return $url . ( '' !== $fragment ? '#' . $fragment : '' );
	}

	/** Trimmed string input, or null when it isn't a string. @param mixed $v */
	public static function str( $v ): ?string {
		return is_string( $v ) ? trim( $v ) : null;
	}
}
