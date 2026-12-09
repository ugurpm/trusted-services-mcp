<?php
/**
 * Just enough of WordPress (and Contact Form 7) to run the plugin outside WordPress.
 * Fakes are deliberately simple; tests reset them with ts_test_reset().
 */

if ( ! in_array( PHP_SAPI, array( 'cli', 'cli-server' ), true ) ) {
	exit; // Never runs inside a website.
}

define( 'ABSPATH', __DIR__ . '/' );
define( 'DAY_IN_SECONDS', 86400 );
define( 'HOUR_IN_SECONDS', 3600 );

$GLOBALS['ts_test'] = array();

function ts_test_reset(): void {
	$routes = $GLOBALS['ts_test']['routes'] ?? array();
	$GLOBALS['ts_test'] = array(
		'filters'    => $GLOBALS['ts_test']['filters'] ?? array(),
		'routes'     => $routes,
		'transients' => array(),
		'http'       => array(),
		'http_calls' => array(),
		'spot'       => array(),
		'cf7'        => null,
		'cf7_seen'   => null,
		'options'    => array(),
	);
	$_SERVER['REMOTE_ADDR'] = '203.0.113.7';
	$_POST                  = array( 'untouched' => 'yes' );
	TS_MCP\Config::reset();
	TS_MCP\Application::reset();
	WPCF7_Submission::$instance = null;
}

// Hooks.
function add_filter( $hook, $cb, $prio = 10, $args = 1 ) {
	$GLOBALS['ts_test']['filters'][ $hook ][ $prio ][] = array( $cb, $args );
	return true;
}
function add_action( $hook, $cb, $prio = 10, $args = 1 ) {
	return add_filter( $hook, $cb, $prio, $args );
}
function remove_filter( $hook, $cb, $prio = 10 ) {
	foreach ( $GLOBALS['ts_test']['filters'][ $hook ][ $prio ] ?? array() as $i => $f ) {
		if ( $f[0] === $cb ) {
			unset( $GLOBALS['ts_test']['filters'][ $hook ][ $prio ][ $i ] );
		}
	}
	return true;
}
function apply_filters( $hook, $value, ...$rest ) {
	$all = $GLOBALS['ts_test']['filters'][ $hook ] ?? array();
	ksort( $all );
	foreach ( $all as $fs ) {
		foreach ( $fs as $f ) {
			$value = call_user_func_array( $f[0], array_slice( array_merge( array( $value ), $rest ), 0, $f[1] ) );
		}
	}
	return $value;
}
function do_action( $hook, ...$args ) {
	apply_filters( $hook, ...( $args ?: array( null ) ) );
}
function __return_true() {
	return true;
}

// Transients.
function get_option( $k, $default = false ) {
	return array_key_exists( $k, $GLOBALS['ts_test']['options'] ?? array() ) ? $GLOBALS['ts_test']['options'][ $k ] : $default;
}
function is_admin() {
	return false;
}
function get_transient( $k ) {
	return $GLOBALS['ts_test']['transients'][ $k ] ?? false;
}
function set_transient( $k, $v, $ttl = 0 ) {
	$GLOBALS['ts_test']['transients'][ $k ] = $v;
	return true;
}

// Misc.
function wp_json_encode( $data, $flags = 0 ) {
	return json_encode( $data, $flags );
}
function wp_slash( $v ) {
	return is_array( $v ) ? array_map( 'wp_slash', $v ) : addslashes( (string) $v );
}
function is_wp_error( $x ) {
	return $x instanceof WP_Error;
}
class WP_Error {
	public $code;
	public $message;
	public function __construct( $code = '', $message = '' ) {
		$this->code    = $code;
		$this->message = $message;
	}
}

// HTTP: routes are URL substrings -> [status, body].
function wp_remote_get( $url, $args = array() ) {
	$GLOBALS['ts_test']['http_calls'][] = $url;
	foreach ( $GLOBALS['ts_test']['http'] as $needle => $r ) {
		if ( false !== strpos( $url, $needle ) ) {
			return $r instanceof WP_Error ? $r : array(
				'response' => array( 'code' => $r[0] ),
				'body'     => json_encode( $r[1] ),
			);
		}
	}
	return array(
		'response' => array( 'code' => 404 ),
		'body'     => '{"status":404,"result":null}',
	);
}
function wp_remote_retrieve_response_code( $r ) {
	return $r['response']['code'];
}
function wp_remote_retrieve_body( $r ) {
	return $r['body'];
}

// REST.
class WP_REST_Request {
	private $method;
	private $route;
	private $query = array();
	private $json  = null;
	public function __construct( $method = 'GET', $route = '' ) {
		$this->method = $method;
		$this->route  = $route;
	}
	public function set_query_params( $p ) {
		$this->query = $p;
	}
	public function get_param( $k ) {
		return $this->query[ $k ] ?? null;
	}
	public function get_route() {
		return $this->route;
	}
	public function get_method() {
		return $this->method;
	}
	public function set_body_json( $data ) {
		$this->json = $data;
	}
	public function get_json_params() {
		return $this->json;
	}
}
class WP_REST_Response {
	private $data;
	private $status;
	private $headers = array();
	public function __construct( $data = null, $status = 200 ) {
		$this->data   = $data;
		$this->status = $status;
	}
	public function get_data() {
		return $this->data;
	}
	public function set_data( $d ) {
		$this->data = $d;
	}
	public function get_status() {
		return $this->status;
	}
	public function header( $k, $v ) {
		$this->headers[ $k ] = $v;
	}
	public function get_headers() {
		return $this->headers;
	}
	public function is_error() {
		return $this->status >= 400;
	}
}
function register_rest_route( $ns, $route, $args ) {
	$GLOBALS['ts_test']['routes'][ '/' . $ns . $route ] = $args;
	return true;
}
/** The ts plugin's spot route, faked: answers from $GLOBALS['ts_test']['spot'] ("trade|district" => bool). */
function ts_test_spot_route( WP_REST_Request $r ) {
	if ( isset( $GLOBALS['ts_test']['spot']['__missing'] ) ) {
		return new WP_REST_Response( array( 'code' => 'rest_no_route' ), 404 );
	}
	$key = strtolower( $r->get_param( 'trade' ) . '|' . $r->get_param( 'district' ) );
	return new WP_REST_Response( array( 'taken' => (bool) ( $GLOBALS['ts_test']['spot'][ $key ] ?? false ) ) );
}
function rest_do_request( $request ) {
	$response = '/ts/v1/spot' === $request->get_route() ? ts_test_spot_route( $request ) : new WP_REST_Response( null, 404 );
	return apply_filters( 'rest_request_after_callbacks', $response, null, $request );
}
/** POST a JSON-RPC body to the plugin's MCP route, like WordPress would. */
function ts_test_post( $body ): array {
	$req = new WP_REST_Request( 'POST', '/ts-mcp/v1/mcp' );
	$req->set_body_json( json_decode( json_encode( $body ), true ) ); // As WordPress parses it.
	$res  = call_user_func( $GLOBALS['ts_test']['routes']['/ts-mcp/v1/mcp'][0]['callback'], $req );
	$json = json_encode( $res->get_data() );
	// Round-trip through JSON like the REST server does.
	return array(
		'status'  => $res->get_status(),
		'headers' => $res->get_headers(),
		'json'    => $json,
		'data'    => json_decode( $json, true ),
	);
}

// Contact Form 7.
class WPCF7_Submission {
	public static $instance = null;
	public static function get_instance() {
		return self::$instance;
	}
}
class TS_Test_CF7_Form {
	public function submit() {
		WPCF7_Submission::$instance = new WPCF7_Submission();
		$GLOBALS['ts_test']['cf7_seen'] = array(
			'post'      => $_POST,
			'skip_spam' => apply_filters( 'wpcf7_skip_spam_check', false, null ),
		);
		return $GLOBALS['ts_test']['cf7'];
	}
}
function wpcf7_contact_form( $id ) {
	return 28073 === $id ? new TS_Test_CF7_Form() : null;
}

require dirname( __DIR__ ) . '/ts-mcp.php';
do_action( 'rest_api_init' );
