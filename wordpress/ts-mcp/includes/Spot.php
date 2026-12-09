<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Trade + council district availability, from the ts-trader-onboarding plugin's GET /ts/v1/spot route,
 * called in-process (no HTTP). This plugin never writes spot data.
 */
class Spot {
	/**
	 * Whether the spot already has a trader, per the ts plugin, or a published listing.
	 *
	 * @param array<string,mixed> $trade A trade from Catalog::trades().
	 * @throws \RuntimeException When the ts route is missing or answers something unexpected.
	 */
	public static function is_taken( array $trade, string $district ): bool {
		$request = new \WP_REST_Request( 'GET', '/ts/v1/spot' );
		$request->set_query_params(
			array(
				'trade'    => $trade['label'],
				'district' => $district,
			)
		);
		$response = rest_do_request( $request );
		if ( is_wp_error( $response ) || $response->is_error() ) {
			throw new \RuntimeException( 'ts/v1/spot failed' );
		}
		$data = $response->get_data();
		if ( ! is_array( $data ) || ! is_bool( $data['taken'] ?? null ) ) {
			throw new \RuntimeException( 'Unexpected answer from ts/v1/spot' );
		}
		// The ts plugin only records a trader's main trade, so a published listing also counts as taken.
		return $data['taken'] || Catalog::has_listed_trader( $trade['slug'], $district );
	}

	/**
	 * Workaround for the ts plugin bug where a trader's second trade reads as free
	 * (e.g. YM Plumbing holds Gas and Plumbing in Redbridge, but spot says Plumber/Redbridge is free).
	 * When /ts/v1/spot answers taken=false for a trade + district that has a published, approved listing,
	 * answer taken=true instead. This also fixes the /join-us/ form, which calls the same route.
	 * Turn off with define( 'TS_MCP_FIX_SPOT_ENDPOINT', false ) once the ts plugin is fixed.
	 *
	 * @param mixed            $response
	 * @param mixed            $handler
	 * @param \WP_REST_Request $request
	 * @return mixed
	 */
	public static function correct_spot_response( $response, $handler, $request ) {
		if ( ! Config::get( 'fix_spot_endpoint' ) || ! ( $request instanceof \WP_REST_Request ) || '/ts/v1/spot' !== $request->get_route() ) {
			return $response;
		}
		$data = $response instanceof \WP_REST_Response ? $response->get_data() : $response;
		if ( ! is_array( $data ) || false !== ( $data['taken'] ?? null ) ) {
			return $response;
		}
		$trade    = Catalog::resolve_trade( (string) $request->get_param( 'trade' ) );
		$district = (string) $request->get_param( 'district' );
		if ( ! $trade || '' === $district || ! Catalog::has_listed_trader( $trade['slug'], $district ) ) {
			return $response;
		}
		$data['taken'] = true;
		if ( $response instanceof \WP_REST_Response ) {
			$response->set_data( $data );
			return $response;
		}
		return $data;
	}
}
