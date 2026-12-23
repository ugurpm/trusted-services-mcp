<?php
/**
 * Plugin Name:       Trusted Services MCP
 * Plugin URI:        https://github.com/ugurpm/trusted-services-mcp
 * Description:       Public MCP endpoint for AI assistants such as Claude: trade availability, local trader search, membership details and trader applications (via the existing /join-us/ form). Read-only apart from sending applications for review. Never approves, reserves or charges anything.
 * Version:           0.5.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            Trusted Services
 * License:           MIT
 *
 * Endpoint: POST /wp-json/ts-mcp/v1/mcp (MCP Streamable HTTP, stateless, JSON responses).
 * Settings are wp-config.php constants (see readme.md); the application mode can also be set under Settings > Trusted Services MCP.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'TS_MCP_PLUGIN_VERSION', '0.5.0' );
define( 'TS_MCP_PLUGIN_DIR', __DIR__ );

require_once __DIR__ . '/includes/Config.php';
require_once __DIR__ . '/includes/Util.php';
require_once __DIR__ . '/includes/Catalog.php';
require_once __DIR__ . '/includes/Listings.php';
require_once __DIR__ . '/includes/Districts.php';
require_once __DIR__ . '/includes/Spot.php';
require_once __DIR__ . '/includes/Schema.php';
require_once __DIR__ . '/includes/Application.php';
require_once __DIR__ . '/includes/Tools.php';
require_once __DIR__ . '/includes/RateLimit.php';
require_once __DIR__ . '/includes/Server.php';
require_once __DIR__ . '/includes/Abilities.php';
require_once __DIR__ . '/includes/Settings.php';

add_action( 'rest_api_init', array( 'TS_MCP\\Server', 'register_routes' ) );
add_action( 'rest_api_init', array( 'TS_MCP\\Listings', 'register_route' ) );
add_filter( 'rest_request_after_callbacks', array( 'TS_MCP\\Spot', 'correct_spot_response' ), 10, 3 );
TS_MCP\Abilities::init();
if ( is_admin() ) {
	TS_MCP\Settings::init();
}
