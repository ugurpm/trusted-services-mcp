<?php
/**
 * Plugin tests, no PHPUnit or WordPress needed: php wordpress/ts-mcp/tests/run.php
 */
require __DIR__ . '/bootstrap.php';

$GLOBALS['ts_failures'] = 0;
$GLOBALS['ts_count']    = 0;

function eq( $actual, $expected, string $label ): void {
	$GLOBALS['ts_count']++;
	if ( $actual !== $expected ) {
		$GLOBALS['ts_failures']++;
		fwrite( STDERR, "  FAIL {$label}\n    expected: " . var_export( $expected, true ) . "\n    actual:   " . var_export( $actual, true ) . "\n" );
	}
}
function ok( $cond, string $label ): void {
	eq( (bool) $cond, true, $label );
}
function test( string $name, callable $fn ): void {
	ts_test_reset();
	echo "- {$name}\n";
	try {
		$fn();
	} catch ( Throwable $e ) {
		$GLOBALS['ts_failures']++;
		fwrite( STDERR, "  ERROR {$name}: " . get_class( $e ) . ': ' . $e->getMessage() . ' at ' . $e->getFile() . ':' . $e->getLine() . "\n" );
	}
}
function rpc( string $method, array $params = array(), $id = 1 ): array {
	return ts_test_post(
		array(
			'jsonrpc' => '2.0',
			'id'      => $id,
			'method'  => $method,
			'params'  => $params,
		)
	);
}
function tool( string $name, array $args = array() ): array {
	$r = rpc( 'tools/call', array( 'name' => $name, 'arguments' => (object) $args ) );
	return $r['data']['result'];
}

const JOIN = 'https://trusted-services.co.uk/join-us/';
const UTM  = 'utm_source=mcp&utm_medium=ai-assistant&utm_campaign=trader-apply-link';

$valid_app = array(
	'trade'               => 'Electrician',
	'area'                => 'Enfield',
	'full_name'           => 'Test Trader',
	'mobile'              => '07700 900123',
	'email'               => 'test@example.com',
	'business_type'       => 'Sole trader',
	'business_size'       => 'Just me',
	'years_trading'       => '3–10 years',
	'insurance'           => 'Yes',
	'emergency'           => 'No',
	'agree_terms_privacy' => true,
	'agree_checks'        => true,
);

test(
	'application mode comes from the settings page option when no constant is set',
	function () {
		eq( TS_MCP\Config::get( 'application_mode' ), 'dry-run', 'default dry-run' );
		$GLOBALS['ts_test']['options']['ts_mcp_application_mode'] = 'live';
		TS_MCP\Config::reset();
		eq( TS_MCP\Config::get( 'application_mode' ), 'live', 'option live' );
		$GLOBALS['ts_test']['options']['ts_mcp_application_mode'] = 'bogus';
		TS_MCP\Config::reset();
		eq( TS_MCP\Config::get( 'application_mode' ), 'dry-run', 'bad option falls back' );
		eq( TS_MCP\Settings::sanitize_mode( 'off' ), 'off', 'sanitize keeps valid' );
		eq( TS_MCP\Settings::sanitize_mode( '<b>' ), 'dry-run', 'sanitize rejects junk' );
	}
);

test(
	'initialize negotiates the protocol version and sends instructions',
	function () {
		$r = rpc( 'initialize', array( 'protocolVersion' => '2025-06-18', 'capabilities' => (object) array(), 'clientInfo' => array( 'name' => 't', 'version' => '1' ) ) );
		eq( $r['status'], 200, 'status' );
		eq( $r['data']['result']['protocolVersion'], '2025-06-18', 'echoes a supported version' );
		eq( $r['data']['result']['serverInfo']['name'], 'trusted-services', 'server name' );
		ok( false !== strpos( $r['data']['result']['instructions'], 'check_trade_availability' ), 'instructions' );
		$r = rpc( 'initialize', array( 'protocolVersion' => '1999-01-01' ) );
		eq( $r['data']['result']['protocolVersion'], '2025-11-25', 'falls back to latest' );
	}
);

test(
	'notifications get 202 and unknown methods an error',
	function () {
		$r = ts_test_post( array( 'jsonrpc' => '2.0', 'method' => 'notifications/initialized' ) );
		eq( $r['status'], 202, 'notification' );
		eq( rpc( 'nope' )['data']['error']['code'], -32601, 'method not found' );
		eq( rpc( 'ping' )['json'], '{"jsonrpc":"2.0","id":1,"result":{}}', 'ping result is an empty object' );
		eq( ts_test_post( array( 'x' => 1 ) )['data']['error']['code'], -32600, 'invalid request' );
	}
);

test(
	'tools/list matches the Node server, and leaves application tools out when off',
	function () {
		$r     = rpc( 'tools/list' );
		$names = array_map( function ( $t ) { return $t['name']; }, $r['data']['result']['tools'] );
		eq( $names, array( 'list_trades_and_areas', 'check_trade_availability', 'get_membership_details', 'find_local_traders', 'get_trader_application_questions', 'submit_trader_application' ), 'names' );
		ok( false !== strpos( $r['json'], '"inputSchema":{"type":"object","properties":{}}' ), 'empty properties stay an object' );
		ok( false === strpos( $r['json'], '$schema' ), 'no $schema keys' );
		foreach ( $r['data']['result']['tools'] as $t ) {
			eq( $t['annotations']['readOnlyHint'], 'submit_trader_application' !== $t['name'], $t['name'] . ' readOnlyHint' );
		}
		define( 'TS_MCP_APPLICATION_MODE', 'off' );
		TS_MCP\Config::reset();
		eq( count( rpc( 'tools/list' )['data']['result']['tools'] ), 4, 'four tools when off' );
		eq( rpc( 'tools/call', array( 'name' => 'submit_trader_application', 'arguments' => array() ) )['data']['error']['code'], -32602, 'application tool gone' );
		add_filter( 'ts_mcp_config', function ( $c ) { $c['application_mode'] = 'dry-run'; return $c; } );
		TS_MCP\Config::reset();
	}
);

test(
	'check_trade_availability: taken, available, listing counts as taken, utm apply link',
	function () {
		$GLOBALS['ts_test']['spot'] = array( 'electrician|enfield' => true );
		$r = tool( 'check_trade_availability', array( 'trade' => 'sparky', 'area' => 'Enfield' ) );
		eq( $r['structuredContent']['status'], 'taken', 'sparky in Enfield' );
		eq( $r['structuredContent']['trade'], 'Electrician', 'trade label' );
		eq( $r['structuredContent']['waitingList'], true, 'waiting list' );

		$r = tool( 'check_trade_availability', array( 'trade' => 'plumber', 'area' => 'Wallington' ) )['structuredContent'];
		eq( $r['status'], 'available', 'plumber in Wallington' );
		eq( $r['area'], array( 'input' => 'Wallington', 'district' => 'Sutton' ), 'Wallington is in Sutton' );
		eq( $r['applyUrl'], JOIN . '?trade=plumber&' . UTM . '#apply', 'apply link' );
		ok( false !== strpos( $r['message'], 'Wallington (Sutton) is available' ), 'message' );

		foreach ( array( array( 'Plumber', 'Redbridge' ), array( 'drains', 'Wallington' ) ) as $c ) {
			eq( tool( 'check_trade_availability', array( 'trade' => $c[0], 'area' => $c[1] ) )['structuredContent']['status'], 'taken', $c[0] . ' in ' . $c[1] );
		}
	}
);

test(
	'check_trade_availability: unknown trade, unknown area, lookup failures',
	function () {
		$r = tool( 'check_trade_availability', array( 'trade' => 'electrican', 'area' => 'Enfield' ) )['structuredContent'];
		eq( $r['status'], 'unknown_trade', 'typo' );
		eq( $r['suggestions'], array( 'Electrician' ), 'suggests the close spelling' );

		$r = tool( 'check_trade_availability', array( 'trade' => 'plumber', 'area' => 'Nowhereville' ) )['structuredContent'];
		eq( $r['status'], 'unknown_area', 'unknown place (postcodes.io 404)' );

		$GLOBALS['ts_test']['http']['/places'] = new WP_Error( 'down' );
		$r = tool( 'check_trade_availability', array( 'trade' => 'plumber', 'area' => 'Somewhere Else' ) )['structuredContent'];
		eq( $r['status'], 'lookup_failed', 'postcodes.io down' );

		$GLOBALS['ts_test']['spot'] = array( '__missing' => true );
		$r = tool( 'check_trade_availability', array( 'trade' => 'roofer', 'area' => 'Merton' ) )['structuredContent'];
		eq( $r['status'], 'lookup_failed', 'ts plugin route missing' );
		ok( isset( $r['applyUrl'] ), 'still links to apply' );
	}
);

test(
	'places and postcodes resolve through postcodes.io and are cached',
	function () {
		$GLOBALS['ts_test']['http']['/postcodes/SM68AB'] = array( 200, array( 'result' => array( 'admin_district' => 'Sutton' ) ) );
		$GLOBALS['ts_test']['http']['/places']           = array(
			200,
			array(
				'result' => array(
					array( 'name_1' => 'Richmond', 'district_borough' => 'Richmondshire', 'region' => 'Yorkshire and The Humber' ),
					array( 'name_1' => 'Richmond', 'district_borough' => 'Richmond upon Thames', 'region' => 'London' ),
				),
			),
		);
		eq( TS_MCP\Districts::resolve( 'SM6 8AB' )['district'], 'Sutton', 'postcode' );
		$r = TS_MCP\Districts::resolve( 'Richmond' );
		eq( $r['district'], 'Richmond upon Thames', 'London first' );
		eq( $r['otherDistricts'], array( 'Richmondshire' ), 'others listed' );
		$calls = count( $GLOBALS['ts_test']['http_calls'] );
		TS_MCP\Districts::resolve( 'Richmond' );
		eq( count( $GLOBALS['ts_test']['http_calls'] ), $calls, 'second lookup cached' );
	}
);

test(
	'find_local_traders returns only public fields of approved listings',
	function () {
		$r = tool( 'find_local_traders', array( 'trade' => 'drains', 'area' => 'Wallington' ) )['structuredContent'];
		eq( $r['status'], 'found', 'found' );
		eq( $r['traders'], array( array( 'businessName' => 'Test Drains Ltd', 'trade' => 'Drainage specialist', 'area' => 'Wallington', 'profileUrl' => 'https://trusted-services.co.uk/drain-specialist-services/wallington/' ) ), 'trader' );
		eq( $r['tradePageUrl'], 'https://trusted-services.co.uk/drain-specialist-services/', 'trade page' );
		$r = tool( 'find_local_traders', array( 'trade' => 'roofer', 'area' => 'Croydon' ) )['structuredContent'];
		eq( $r['status'], 'none_found', 'none' );
		eq( $r['traders'], array(), 'empty list' );
		eq( $r['requestUrl'], 'https://trusted-services.co.uk/find-a-local-pro/', 'request link' );
		add_filter( 'ts_mcp_listings', function ( $l ) { $l[] = array( 'businessName' => 'Hidden', 'trade' => 'roofer', 'district' => 'Croydon', 'pageUrl' => 'x', 'status' => 'pending', 'approved' => false ); return $l; } );
		eq( tool( 'find_local_traders', array( 'trade' => 'roofer', 'area' => 'Croydon' ) )['structuredContent']['status'], 'none_found', 'pending listing hidden' );
		remove_filter( 'ts_mcp_listings', end( $GLOBALS['ts_test']['filters']['ts_mcp_listings'][10] )[0] );
	}
);

test(
	'invalid arguments are tool errors, not crashes',
	function () {
		$r = tool( 'check_trade_availability', array( 'trade' => 'plumber' ) );
		eq( $r['isError'], true, 'missing area' );
		$r = tool( 'check_trade_availability', array( 'trade' => 'plumber', 'area' => str_repeat( 'x', 81 ) ) );
		eq( $r['isError'], true, 'area too long' );
		$r = tool( 'find_local_traders', array( 'trade' => 'plumber', 'area' => 'Merton', 'limit' => 500 ) );
		eq( $r['isError'], true, 'limit capped by schema' );
	}
);

test(
	'get_membership_details quotes the public page',
	function () {
		$r = tool( 'get_membership_details' )['structuredContent'];
		eq( $r['price']['monthlyExVat'], 60, 'price' );
		eq( $r['sourceUrl'], JOIN, 'source' );
		eq( $r['applyUrl'], JOIN . '?utm_source=mcp&utm_medium=ai-assistant&utm_campaign=membership-details#apply', 'apply link' );
		eq( $GLOBALS['ts_test']['http_calls'], array(), 'no network' );
	}
);

test(
	'submit_trader_application: needs input, summary first, dry run',
	function () use ( $valid_app ) {
		$r = tool( 'submit_trader_application', array( 'trade' => 'Electrician' ) )['structuredContent'];
		eq( $r['status'], 'needs_input', 'missing answers' );
		$bad = array_merge( $valid_app, array( 'mobile' => '12345' ) );
		$r   = tool( 'submit_trader_application', $bad )['structuredContent'];
		eq( $r['problems'], array( array( 'field' => 'mobile', 'message' => 'Please enter a UK number, like 07700 900123.' ) ), 'UK mobile check' );
		$r = tool( 'submit_trader_application', array_merge( $valid_app, array( 'agree_checks' => false ) ) )['structuredContent'];
		eq( $r['status'], 'needs_input', 'must agree' );

		$GLOBALS['ts_test']['spot'] = array( 'electrician|enfield' => true );
		$r = tool( 'submit_trader_application', $valid_app )['structuredContent'];
		eq( $r['status'], 'needs_confirmation', 'summary first' );
		eq( $r['areaStatus'], 'taken', 'area status' );
		ok( ! isset( $r['summary']['agree_checks'] ), 'agreements not echoed' );

		$r = tool( 'submit_trader_application', array_merge( $valid_app, array( 'confirmed' => true ) ) )['structuredContent'];
		eq( $r['status'], 'dry_run', 'dry run by default' );
		eq( $r['fields']['utm_source'], 'mcp', 'attributed' );
		eq( $GLOBALS['ts_test']['cf7_seen'], null, 'form not called' );
	}
);

test(
	'submit_trader_application live: posts the CF7 form in-process and restores $_POST',
	function () use ( $valid_app ) {
		add_filter( 'ts_mcp_config', function ( $c ) { $c['application_mode'] = 'live'; return $c; } );
		TS_MCP\Config::reset();
		$GLOBALS['ts_test']['cf7'] = array( 'status' => 'mail_sent', 'message' => 'Thanks!' );
		$r = tool( 'submit_trader_application', array_merge( $valid_app, array( 'confirmed' => true, 'marketing_updates' => true ) ) )['structuredContent'];
		eq( $r['status'], 'submitted', 'submitted' );
		eq( $GLOBALS['ts_test']['cf7_seen']['skip_spam'], true, 'spam check skipped only during the call' );
		eq( $GLOBALS['ts_test']['cf7_seen']['post']['trade'], 'Electrician', 'trade posted' );
		eq( $GLOBALS['ts_test']['cf7_seen']['post']['marketing'], array( 'Send me occasional updates about new areas' ), 'marketing checkbox' );
		eq( $GLOBALS['ts_test']['cf7_seen']['post']['_wpcf7_unit_tag'], 'wpcf7-f28073-p28074-o1', 'unit tag' );
		eq( $_POST, array( 'untouched' => 'yes' ), '$_POST restored' );
		eq( apply_filters( 'wpcf7_skip_spam_check', false ), false, 'spam check back on' );

		$r = tool( 'submit_trader_application', array_merge( $valid_app, array( 'confirmed' => true ) ) )['structuredContent'];
		eq( $r['status'], 'failed', 'only one per request' );
		ok( false !== strpos( $r['fallbackUrl'], 'trade=electrician&area=Enfield&' . UTM . '#apply' ), 'fallback link' );

		ts_test_reset();
		TS_MCP\Config::reset();
		$GLOBALS['ts_test']['cf7'] = array( 'status' => 'validation_failed', 'message' => 'Errors', 'invalid_fields' => array( 'email' => array( 'reason' => 'Bad email', 'idref' => null ) ) );
		$r = tool( 'submit_trader_application', array_merge( $valid_app, array( 'confirmed' => true ) ) )['structuredContent'];
		eq( $r['status'], 'rejected', 'rejected' );
		eq( $r['invalidFields'], array( array( 'field' => 'email', 'message' => 'Bad email' ) ), 'invalid fields' );
		array_pop( $GLOBALS['ts_test']['filters']['ts_mcp_config'][10] );
	}
);

test(
	'rate limits: per IP, and sent applications',
	function () use ( $valid_app ) {
		add_filter( 'ts_mcp_config', function ( $c ) { $c['rate_per_minute'] = 2; $c['applications_per_hour'] = 1; return $c; } );
		TS_MCP\Config::reset();
		eq( rpc( 'ping' )['status'], 200, '1st' );
		eq( rpc( 'ping' )['status'], 200, '2nd' );
		$r = rpc( 'ping', array(), 9 );
		eq( $r['status'], 429, '3rd blocked' );
		eq( $r['data']['error']['code'], -32029, 'JSON-RPC error' );
		eq( $r['data']['id'], 9, 'keeps the id' );
		ok( (int) $r['headers']['Retry-After'] > 0, 'Retry-After' );
		$_SERVER['REMOTE_ADDR'] = '198.51.100.1';
		eq( rpc( 'ping' )['status'], 200, 'other IP unaffected' );

		$_SERVER['REMOTE_ADDR'] = '198.51.100.2';
		$send = function () use ( $valid_app ) {
			return rpc( 'tools/call', array( 'name' => 'submit_trader_application', 'arguments' => array_merge( $valid_app, array( 'confirmed' => true ) ) ) );
		};
		eq( $send()['status'], 200, 'first application' );
		$r = $send();
		eq( $r['status'], 429, 'second application blocked' );
		ok( false !== strpos( $r['data']['error']['message'], '/join-us/' ), 'points to the website' );
		array_pop( $GLOBALS['ts_test']['filters']['ts_mcp_config'][10] );
	}
);

test(
	'traders come and go with their records, with no plugin update',
	function () {
		$find  = function ( $trade, $area ) {
			return array_column( tool( 'find_local_traders', array( 'trade' => $trade, 'area' => $area ) )['structuredContent']['traders'], 'businessName' );
		};
		$taken = function ( $trade, $area ) {
			return tool( 'check_trade_availability', array( 'trade' => $trade, 'area' => $area ) )['structuredContent']['status'];
		};
		eq( $find( 'gas', 'Redbridge' ), array( 'Test Heating' ), 'own page' );
		eq( $find( 'plumber', 'Redbridge' ), array( 'Test Heating' ), 'extra page' );
		eq( $find( 'painter', 'Merton' ), array(), 'mapped page without a trader' );

		// Suspended: off the website, spot and extra page kept.
		$GLOBALS['ts_test']['traders'][103]['live'] = false;
		eq( $find( 'plumber', 'Redbridge' ), array(), 'suspended: not shown' );
		eq( $taken( 'plumber', 'Redbridge' ), 'taken', 'suspended: extra page kept' );

		// Cancelled: spot released, both trades free, even with the 5th column still in place.
		$GLOBALS['ts_test']['traders'][103]['holds'] = false;
		eq( $find( 'gas', 'Redbridge' ), array(), 'cancelled: main page' );
		eq( $find( 'plumber', 'Redbridge' ), array(), 'cancelled: extra page' );
		eq( $taken( 'plumber', 'Redbridge' ), 'available', 'cancelled: extra page free' );

		// New trader goes live on the empty page.
		$GLOBALS['ts_test']['traders'][104] = array( 'key' => 'painter-decorator|merton', 'pub_name' => 'New Painter', 'live' => true, 'holds' => true );
		eq( $find( 'painter', 'Wimbledon' ), array( 'New Painter' ), 'new trader shown' );
		eq( $taken( 'painter', 'Merton' ), 'taken', 'new trader holds the spot' );

		// Unpublished page: not shown.
		unset( $GLOBALS['ts_test']['pages'][5] );
		eq( $find( 'painter', 'Merton' ), array(), 'unpublished page' );
	}
);

test(
	'GET /ts-mcp/v1/listings gives public facts only',
	function () {
		$res = call_user_func( $GLOBALS['ts_test']['routes']['/ts-mcp/v1/listings'][0]['callback'] );
		$l   = $res->get_data()['listings'];
		eq( count( $l ), 4, 'four listings' );
		eq( $l[1], array( 'businessName' => 'Test Drains Ltd', 'trade' => 'drainage-specialist', 'district' => 'Sutton', 'areaName' => 'Wallington', 'pageUrl' => 'https://trusted-services.co.uk/drain-specialist-services/wallington/', 'status' => 'active', 'approved' => true ), 'shape' );
		ok( false === strpos( json_encode( $l ), '07700' ), 'no phone numbers' );
	}
);

test(
	'the /ts/v1/spot fix marks second trades with a published trader as taken',
	function () {
		$req = new WP_REST_Request( 'GET', '/ts/v1/spot' );
		$req->set_query_params( array( 'trade' => 'plumber', 'district' => 'redbridge' ) );
		eq( rest_do_request( $req )->get_data(), array( 'taken' => true ), 'Plumber/Redbridge taken' );
		$req->set_query_params( array( 'trade' => 'Painter & decorator', 'district' => 'merton' ) );
		eq( rest_do_request( $req )->get_data(), array( 'taken' => false ), 'Painter/Merton free' );
		$req->set_query_params( array( 'trade' => 'roofer', 'district' => 'merton' ) );
		eq( rest_do_request( $req )->get_data(), array( 'taken' => false ), 'others untouched' );
		add_filter( 'ts_mcp_config', function ( $c ) { $c['fix_spot_endpoint'] = false; return $c; } );
		TS_MCP\Config::reset();
		$req->set_query_params( array( 'trade' => 'plumber', 'district' => 'redbridge' ) );
		eq( rest_do_request( $req )->get_data(), array( 'taken' => false ), 'can be turned off' );
		array_pop( $GLOBALS['ts_test']['filters']['ts_mcp_config'][10] );
	}
);

test(
	'GET is not allowed',
	function () {
		$res = call_user_func( $GLOBALS['ts_test']['routes']['/ts-mcp/v1/mcp'][1]['callback'] );
		eq( $res->get_status(), 405, '405' );
	}
);

echo "\n{$GLOBALS['ts_count']} checks, {$GLOBALS['ts_failures']} failed\n";
exit( $GLOBALS['ts_failures'] ? 1 : 0 );
