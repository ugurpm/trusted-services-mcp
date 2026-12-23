<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Traders shown on the website right now, read on every request from the ts-trader-onboarding plugin:
 * its Area pages setting ("page ID | trade | council district | label | trader record ID") and trader records.
 * Nothing is stored or cached here, so a trader who goes live, is cancelled or removed appears or
 * disappears by itself, without a new version of this plugin.
 */
class Listings {
	/** Live traders on published pages. Empty when the ts plugin is not active. @return array<int,array<string,mixed>> */
	public static function live(): array {
		$out = array();
		foreach ( self::rows() as $row ) {
			$id    = self::live_trader( $row );
			$trade = $id ? Catalog::resolve_trade( $row['trade'] ) : null;
			$name  = $id ? trim( (string) \TS_TO_Records::meta( $id, 'pub_name' ) ) : '';
			$url   = $id && 'publish' === get_post_status( $row['page'] ) ? (string) get_permalink( $row['page'] ) : '';
			if ( ! $trade || '' === $name || '' === $url ) {
				continue;
			}
			$listing = array(
				'businessName' => $name,
				'trade'        => $trade['slug'],
				'district'     => $row['district'],
			);
			if ( $row['label'] !== $row['district'] ) {
				$listing['areaName'] = $row['label'];
			}
			$out[] = $listing + array(
				'pageUrl'  => $url,
				'status'   => 'active',
				'approved' => true,
			);
		}
		return $out;
	}

	/**
	 * Whether a trader has this trade + district as an extra page (5th column of the Area pages line).
	 * /ts/v1/spot only knows a trader's main trade. Holding the main spot is enough here: a suspended
	 * trader is off the website but keeps their pages.
	 */
	public static function is_extra_page_held( string $trade_slug, string $district ): bool {
		foreach ( self::rows() as $row ) {
			if ( ! $row['trader'] || Util::slugify( $row['district'] ) !== Util::slugify( $district ) ) {
				continue;
			}
			$trade = Catalog::resolve_trade( $row['trade'] );
			$key   = (string) \TS_TO_Records::meta( $row['trader'], 'key' );
			if ( $trade && $trade['slug'] === $trade_slug && '' !== $key && (int) \TS_TO_Workflow::claim_holder( $key ) === $row['trader'] ) {
				return true;
			}
		}
		return false;
	}

	/** The trader live on this page: the page's own trade + district first, else the trader named in the 5th column. */
	private static function live_trader( array $row ): int {
		$id = (int) \TS_TO_Activation::live_trader_for_key( \TS_TO_Records::make_key( $row['trade'], $row['district'] ) );
		if ( $id || ! $row['trader'] ) {
			return $id;
		}
		$key = (string) \TS_TO_Records::meta( $row['trader'], 'key' );
		return '' !== $key && (int) \TS_TO_Activation::live_trader_for_key( $key ) === $row['trader'] ? $row['trader'] : 0;
	}

	/** Parsed Area pages lines. @return array<int,array{page:int,trade:string,district:string,label:string,trader:int}> */
	private static function rows(): array {
		foreach ( array( 'TS_TO_Settings', 'TS_TO_Records', 'TS_TO_Activation', 'TS_TO_Workflow' ) as $class ) {
			if ( ! class_exists( $class ) ) {
				return array();
			}
		}
		$rows = array();
		foreach ( preg_split( '/\r\n|\r|\n/', (string) \TS_TO_Settings::get( 'area_pages' ) ) as $line ) {
			$line = trim( $line );
			$p    = array_map( 'trim', explode( '|', $line ) );
			if ( '' === $line || '#' === $line[0] || count( $p ) < 3 || (int) $p[0] < 1 || '' === $p[1] || '' === $p[2] ) {
				continue;
			}
			$rows[] = array(
				'page'     => (int) $p[0],
				'trade'    => $p[1],
				'district' => $p[2],
				'label'    => isset( $p[3] ) && '' !== $p[3] ? $p[3] : $p[2],
				'trader'   => isset( $p[4] ) ? max( 0, (int) $p[4] ) : 0,
			);
		}
		return $rows;
	}

	/** GET /ts-mcp/v1/listings: the same public facts as find_local_traders, for the Node server. */
	public static function register_route(): void {
		register_rest_route(
			'ts-mcp/v1',
			'/listings',
			array(
				array(
					'methods'             => 'GET',
					'callback'            => array( self::class, 'respond' ),
					'permission_callback' => '__return_true',
				),
			)
		);
	}

	public static function respond(): \WP_REST_Response {
		$res = new \WP_REST_Response( array( 'listings' => Catalog::listable() ) );
		$res->header( 'Cache-Control', 'no-store' );
		return $res;
	}
}
