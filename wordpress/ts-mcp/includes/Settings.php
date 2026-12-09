<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Settings > Trusted Services MCP: lets an admin switch trader applications between off, dry-run and live
 * without editing wp-config.php. A TS_MCP_APPLICATION_MODE constant, when defined, wins and the page says so.
 */
class Settings {
	const PAGE  = 'ts-mcp';
	const GROUP = 'ts_mcp_settings';

	public static function init(): void {
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
	}

	public static function register(): void {
		register_setting(
			self::GROUP,
			Config::MODE_OPTION,
			array(
				'type'              => 'string',
				'default'           => 'dry-run',
				'sanitize_callback' => array( __CLASS__, 'sanitize_mode' ),
			)
		);
	}

	/** @param mixed $value */
	public static function sanitize_mode( $value ): string {
		return in_array( $value, Config::MODES, true ) ? (string) $value : 'dry-run';
	}

	public static function menu(): void {
		add_options_page( 'Trusted Services MCP', 'Trusted Services MCP', 'manage_options', self::PAGE, array( __CLASS__, 'render' ) );
	}

	public static function render(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$labels = array(
			'off'     => 'Off: the application tools are hidden from AI assistants',
			'dry-run' => 'Dry run: applications are checked but never sent (default)',
			'live'    => 'Live: applications are sent through the /join-us/ form, like a normal application',
		);
		$stored   = Config::stored_mode();
		$constant = defined( 'TS_MCP_APPLICATION_MODE' );
		echo '<div class="wrap"><h1>Trusted Services MCP</h1>';
		echo '<p>MCP endpoint: <code>' . esc_html( rest_url( 'ts-mcp/v1/mcp' ) ) . '</code></p>';
		echo '<p>Applications sent from AI assistants arrive as normal /join-us/ applications. Nothing is ever approved, reserved or charged automatically.</p>';
		if ( $constant ) {
			echo '<div class="notice notice-info inline"><p>TS_MCP_APPLICATION_MODE is set in wp-config.php to <strong>' . esc_html( (string) Config::get( 'application_mode' ) ) . '</strong>, which overrides this page.</p></div>';
		}
		echo '<form method="post" action="options.php">';
		settings_fields( self::GROUP );
		echo '<h2>Trader applications</h2><fieldset>';
		foreach ( $labels as $mode => $label ) {
			echo '<p><label><input type="radio" name="' . esc_attr( Config::MODE_OPTION ) . '" value="' . esc_attr( $mode ) . '"' . checked( $stored, $mode, false ) . disabled( $constant, true, false ) . '> ' . esc_html( $label ) . '</label></p>';
		}
		echo '</fieldset>';
		if ( ! $constant ) {
			submit_button();
		}
		echo '</form></div>';
	}
}
