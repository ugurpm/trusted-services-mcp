<?php
/**
 * Plugin Name: Trusted Services – MCP application allowlist
 * Description: Lets trader applications sent by the Trusted Services MCP server past reCAPTCHA on the
 *              /join-us/ form (Contact Form 7 id 28073), and only those. Install as a must-use plugin
 *              (wp-content/mu-plugins/) or paste into the ts-trader-onboarding plugin.
 *
 * Setup: add a long random secret to wp-config.php, and the same value to the MCP server's TS_MCP_SUBMIT_KEY:
 *     define( 'TS_MCP_SUBMIT_KEY', 'paste-a-long-random-string-here' );
 *
 * Without the constant this does nothing, so reCAPTCHA keeps blocking server-side submissions.
 * It only skips the spam check. Every other rule of the form still applies, the normal emails are sent,
 * and nothing is approved or charged.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_filter(
	'wpcf7_spam',
	function ( $spam, $submission = null ) {
		if ( ! $spam || ! defined( 'TS_MCP_SUBMIT_KEY' ) || strlen( (string) TS_MCP_SUBMIT_KEY ) < 24 ) {
			return $spam;
		}
		$form = $submission ? $submission->get_contact_form() : null;
		if ( ! $form || 28073 !== (int) $form->id() ) {
			return $spam;
		}
		$sent = isset( $_SERVER['HTTP_X_TS_MCP_KEY'] ) ? (string) $_SERVER['HTTP_X_TS_MCP_KEY'] : '';
		if ( '' !== $sent && hash_equals( (string) TS_MCP_SUBMIT_KEY, $sent ) ) {
			return false; // A known MCP server sent it; let it through to the normal review emails.
		}
		return $spam;
	},
	100,
	2
);
