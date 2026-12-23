<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Trades, districts, membership facts and the application form, from data/catalog.json.
 * Trader listings are not in that file: they are read live, see Listings.
 * That file is generated from the Node server's sources (npm run export:wp),
 * so the plugin and the server always agree. Filters: ts_mcp_trades, ts_mcp_listings.
 */
class Catalog {
	/** @var array<string,mixed>|null */
	private static $data = null;
	/** @var array<string,mixed>|null */
	private static $tools = null;

	/** @return array<string,mixed> */
	public static function data(): array {
		if ( null === self::$data ) {
			self::$data = self::load( 'catalog.json' );
		}
		return self::$data;
	}

	/** Tool definitions and server instructions, as the Node server lists them. @return array<string,mixed> */
	public static function tool_definitions(): array {
		if ( null === self::$tools ) {
			self::$tools = self::load( 'tools.json' );
		}
		return self::$tools;
	}

	/** @return array<string,mixed> */
	private static function load( string $file ): array {
		$raw  = file_get_contents( TS_MCP_PLUGIN_DIR . '/data/' . $file ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		$data = json_decode( (string) $raw, true );
		return is_array( $data ) ? $data : array();
	}

	/** @return array<int,array{label:string,slug:string,aliases:array<int,string>,hubPath?:string}> */
	public static function trades(): array {
		return (array) apply_filters( 'ts_mcp_trades', self::data()['trades'] );
	}

	/** Every listing, unfiltered. Use listable() for what homeowners may see. @return array<int,array<string,mixed>> */
	public static function listings(): array {
		return (array) apply_filters( 'ts_mcp_listings', Listings::live() );
	}

	/** Active and approved listings only. @return array<int,array<string,mixed>> */
	public static function listable(): array {
		return array_values(
			array_filter(
				self::listings(),
				function ( $l ) {
					return isset( $l['status'], $l['approved'] ) && 'active' === $l['status'] && true === $l['approved'];
				}
			)
		);
	}

	/** A live listing, or an extra page kept by a trader who holds their main spot. */
	public static function has_listed_trader( string $trade_slug, string $district ): bool {
		$d = Util::slugify( $district );
		foreach ( self::listable() as $l ) {
			if ( $l['trade'] === $trade_slug && Util::slugify( $l['district'] ) === $d ) {
				return true;
			}
		}
		return Listings::is_extra_page_held( $trade_slug, $district );
	}

	/** @return array<string,string> */
	public static function urls(): array {
		return self::data()['urls'];
	}

	/** @return array<string,string> */
	public static function utm(): array {
		return self::data()['utm'];
	}

	/** Find a trade by label, slug or alias. @return array<string,mixed>|null */
	public static function resolve_trade( string $input ): ?array {
		$key = Util::match_key( $input );
		if ( '' === $key ) {
			return null;
		}
		foreach ( self::trades() as $t ) {
			foreach ( self::names( $t ) as $n ) {
				if ( Util::match_key( $n ) === $key ) {
					return $t;
				}
			}
		}
		return null;
	}

	/** Likely trades for input that didn't match. Same rules as suggestTrades(). @return array<int,string> */
	public static function suggest_trades( string $input ): array {
		$key    = Util::match_key( $input );
		$trades = self::trades();
		$close  = array();
		foreach ( $trades as $t ) {
			foreach ( self::names( $t ) as $n ) {
				$k = Util::match_key( $n );
				if ( Util::edit_distance( $k, $key ) <= max( 1, (int) floor( strlen( $k ) / 4 ) ) ) {
					$close[] = $t['label'];
					break;
				}
			}
		}
		if ( $close ) {
			return $close;
		}
		$words = array_filter(
			explode( '-', $key ),
			function ( $w ) {
				return strlen( $w ) > 2;
			}
		);
		$hits  = array();
		foreach ( $trades as $t ) {
			foreach ( self::names( $t ) as $n ) {
				$nk = Util::match_key( $n );
				foreach ( $words as $w ) {
					if ( false !== strpos( $nk, $w ) ) {
						$hits[] = $t['label'];
						continue 3;
					}
				}
			}
		}
		return $hits ? $hits : array_map(
			function ( $t ) {
				return $t['label'];
			},
			$trades
		);
	}

	/** @param array<string,mixed> $t @return array<int,string> */
	private static function names( array $t ): array {
		return array_merge( array( $t['label'], $t['slug'] ), $t['aliases'] );
	}

	/** For tests. */
	public static function reset(): void {
		self::$data  = null;
		self::$tools = null;
	}
}
