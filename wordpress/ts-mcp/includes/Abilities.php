<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Also registers the read-only tools as WordPress Abilities (WordPress 6.9+), so WordPress's own AI features
 * and the MCP Adapter can reuse them. They are kept out of the MCP Adapter's default server unless the
 * ts_mcp_abilities_public filter returns true: the public endpoint is this plugin's own /wp-json/ts-mcp/v1/mcp,
 * because the adapter's transport needs a logged-in user. Does nothing on older WordPress.
 */
class Abilities {
	const CATEGORY = 'trusted-services';

	const READ_ONLY_TOOLS = array( 'list_trades_and_areas', 'check_trade_availability', 'get_membership_details', 'find_local_traders' );

	public static function init(): void {
		add_action( 'wp_abilities_api_categories_init', array( self::class, 'register_category' ) );
		add_action( 'wp_abilities_api_init', array( self::class, 'register_abilities' ) );
	}

	public static function register_category(): void {
		if ( function_exists( 'wp_register_ability_category' ) ) {
			wp_register_ability_category(
				self::CATEGORY,
				array(
					'label'       => 'Trusted Services',
					'description' => 'Trade availability, local traders and membership details for trusted-services.co.uk.',
				)
			);
		}
	}

	public static function register_abilities(): void {
		if ( ! function_exists( 'wp_register_ability' ) ) {
			return;
		}
		$public = (bool) apply_filters( 'ts_mcp_abilities_public', false );
		foreach ( Tools::definitions() as $def ) {
			if ( ! in_array( $def['name'], self::READ_ONLY_TOOLS, true ) ) {
				continue;
			}
			$wire  = Server::wire_definition( $def );
			$schema = $wire['inputSchema'];
			$name  = $def['name'];
			$args  = array(
				'label'               => $def['title'] ?? $name,
				'description'         => $def['description'] ?? '',
				'category'            => self::CATEGORY,
				'execute_callback'    => function ( $input = null ) use ( $name, $schema ) {
					list( $clean, $problems ) = Schema::validate( $input, (array) json_decode( (string) wp_json_encode( $schema ), true ) );
					if ( $problems ) {
						return new \WP_Error( 'ts_mcp_invalid_input', $problems[0]['field'] . ': ' . $problems[0]['message'] );
					}
					return Tools::call( $name, $clean );
				},
				'permission_callback' => '__return_true',
				'meta'                => array(
					'annotations'  => $def['annotations'] ?? array(),
					'show_in_rest' => false,
					'mcp'          => array(
						'public' => $public,
						'type'   => 'tool',
					),
				),
			);
			if ( ! empty( $def['inputSchema']['properties'] ) ) {
				$args['input_schema'] = $schema;
			}
			if ( isset( $wire['outputSchema'] ) ) {
				$args['output_schema'] = $wire['outputSchema'];
			}
			wp_register_ability( 'trusted-services/' . str_replace( '_', '-', $name ), $args );
		}
	}
}
