<?php
/**
 * Serves the plugin's MCP route over real HTTP with the test fakes, so a real MCP client can talk to it:
 *   php -S 127.0.0.1:8765 wordpress/ts-mcp/tests/http-router.php
 *   MCP_URL=http://127.0.0.1:8765/mcp npm run smoke
 */
require __DIR__ . '/bootstrap.php';
ts_test_reset();
$GLOBALS['ts_test']['spot'] = array( 'electrician|enfield' => true );

$method = $_SERVER['REQUEST_METHOD'];
$routes = $GLOBALS['ts_test']['routes']['/ts-mcp/v1/mcp'];
if ( 'POST' !== $method ) {
	$res = call_user_func( $routes[1]['callback'] );
} else {
	$req = new WP_REST_Request( 'POST', '/ts-mcp/v1/mcp' );
	$req->set_body_json( json_decode( (string) file_get_contents( 'php://input' ), true ) );
	$res = call_user_func( $routes[0]['callback'], $req );
}
http_response_code( $res->get_status() );
header( 'Content-Type: application/json; charset=UTF-8' );
foreach ( $res->get_headers() as $k => $v ) {
	header( "$k: $v" );
}
echo json_encode( $res->get_data() );
