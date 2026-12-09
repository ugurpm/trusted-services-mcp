<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Turns "Wallington", "SM6", "SM6 8AB" or "Merton" into the council district the ts/v1/spot route expects.
 * Built-in list first, then postcodes.io (same lookup the /join-us/ form uses). Port of src/data/districts.ts.
 *
 * Returns array{status:'ok',district:string,place:string,otherDistricts?:string[]}
 *       | array{status:'not_found'|'error',place:string}
 */
class Districts {
	const FULL_POSTCODE = '/^[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}$/i';
	const OUTCODE       = '/^[a-z]{1,2}\d[a-z\d]?$/i';
	const BIG_UNITARY   = '/^(North Yorkshire|Cumberland|Westmorland and Furness|Somerset|Buckinghamshire|Dorset|Wiltshire|Cornwall|Northumberland|County Durham|Shropshire|Herefordshire, County of)$/';

	/** @return array<string,mixed> */
	public static function resolve( string $input ): array {
		$static = self::resolve_static( $input );
		if ( 'ok' === $static['status'] ) {
			return $static;
		}
		return self::resolve_postcodes_io( $input );
	}

	/** @return array<string,mixed> */
	public static function resolve_static( string $input ): array {
		$place = trim( $input );
		$known = array();
		$data  = Catalog::data();
		foreach ( array_merge( $data['londonBoroughs'], $data['pageDistricts'] ) as $d ) {
			$known[ Util::norm( $d ) ] = $d;
		}
		foreach ( $data['placeAliases'] as $alias => $d ) {
			$known[ Util::norm( $alias ) ] = $d;
		}
		$key = (string) preg_replace( '/,.*$/', '', $place );
		$key = Util::norm( (string) preg_replace( '/^(london borough of|royal borough of)\s+/i', '', $key ) );
		return isset( $known[ $key ] )
			? array( 'status' => 'ok', 'district' => $known[ $key ], 'place' => $place )
			: array( 'status' => 'not_found', 'place' => $place );
	}

	/** @return array<string,mixed> */
	public static function resolve_postcodes_io( string $input ): array {
		$place = trim( $input );
		$api   = (string) Config::get( 'postcodes_api' );
		if ( '' === $api ) {
			return array( 'status' => 'not_found', 'place' => $place );
		}
		$cache_key = 'ts_mcp_d_' . md5( strtolower( $place ) );
		$cached    = get_transient( $cache_key );
		if ( is_array( $cached ) ) {
			return $cached;
		}
		try {
			$result = self::lookup( $api, $place );
		} catch ( \RuntimeException $e ) {
			return array( 'status' => 'error', 'place' => $place );
		}
		set_transient( $cache_key, $result, DAY_IN_SECONDS );
		return $result;
	}

	/** @return array<string,mixed> */
	private static function lookup( string $api, string $place ): array {
		$compact = strtoupper( (string) preg_replace( '/\s+/', '', $place ) );
		if ( preg_match( self::FULL_POSTCODE, $place ) ) {
			$r = self::get( $api, '/postcodes/' . rawurlencode( $compact ) );
			return ! empty( $r['admin_district'] )
				? array( 'status' => 'ok', 'district' => $r['admin_district'], 'place' => $place )
				: array( 'status' => 'not_found', 'place' => $place );
		}
		if ( preg_match( self::OUTCODE, $compact ) ) {
			$r  = self::get( $api, '/outcodes/' . rawurlencode( $compact ) );
			$ds = isset( $r['admin_district'] ) && is_array( $r['admin_district'] ) ? array_values( $r['admin_district'] ) : array();
			if ( ! $ds ) {
				return array( 'status' => 'not_found', 'place' => $place );
			}
			$out = array( 'status' => 'ok', 'district' => $ds[0], 'place' => $place );
			if ( count( $ds ) > 1 ) {
				$out['otherDistricts'] = array_slice( $ds, 1 );
			}
			return $out;
		}
		$name    = trim( (string) preg_replace( '/,.*$/', '', $place ) );
		$results = self::get( $api, '/places?limit=30&q=' . rawurlencode( $name ) );
		$results = is_array( $results ) ? $results : array();
		$seen    = array();
		$cands   = array();
		foreach ( array_values( $results ) as $i => $p ) {
			if ( ! is_array( $p ) || Util::norm( (string) ( $p['name_1'] ?? '' ) ) !== Util::norm( $name ) ) {
				continue;
			}
			$borough = (string) ( $p['district_borough'] ?? '' );
			$d       = '' !== $borough ? $borough : (string) ( $p['county_unitary'] ?? '' );
			if ( '' === $borough && preg_match( self::BIG_UNITARY, $d ) && preg_match( '/Town|City/', (string) ( $p['local_type'] ?? '' ) ) ) {
				$d = (string) $p['name_1'];
			}
			if ( '' === $d || isset( $seen[ $d ] ) ) {
				continue;
			}
			$seen[ $d ] = true;
			$region     = (string) ( $p['region'] ?? '' );
			$rank       = ( Util::norm( $d ) === Util::norm( (string) $p['name_1'] ) ? 0 : ( 'London' === $region ? 1 : 2 ) ) * 100 + $i;
			$cands[]    = array( 'd' => $d, 'k' => $rank );
		}
		if ( ! $cands ) {
			return array( 'status' => 'not_found', 'place' => $place );
		}
		usort(
			$cands,
			function ( $a, $b ) {
				return $a['k'] - $b['k'];
			}
		);
		$out = array( 'status' => 'ok', 'district' => $cands[0]['d'], 'place' => $place );
		if ( count( $cands ) > 1 ) {
			$out['otherDistricts'] = array_map(
				function ( $c ) {
					return $c['d'];
				},
				array_slice( $cands, 1, 9 )
			);
		}
		return $out;
	}

	/**
	 * GET JSON from postcodes.io. Null on 404, throws on other failures.
	 *
	 * @return mixed
	 */
	private static function get( string $api, string $path ) {
		$res = wp_remote_get(
			rtrim( $api, '/' ) . $path,
			array(
				'timeout' => 8,
				'headers' => array( 'Accept' => 'application/json' ),
			)
		);
		if ( is_wp_error( $res ) ) {
			throw new \RuntimeException( 'postcodes.io unreachable' );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		if ( 404 === $code ) {
			return null;
		}
		if ( $code < 200 || $code >= 300 ) {
			throw new \RuntimeException( 'postcodes.io returned ' . $code );
		}
		$body = json_decode( (string) wp_remote_retrieve_body( $res ), true );
		return is_array( $body ) && array_key_exists( 'result', $body ) ? $body['result'] : null;
	}
}
