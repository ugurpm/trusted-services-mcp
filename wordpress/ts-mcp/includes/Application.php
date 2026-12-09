<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Trader applications: the one agreed write. Sends the application through the /join-us/ Contact Form 7 form,
 * in-process, exactly as if the trader filled it in, so every existing hook (emails, the ts onboarding plugin)
 * runs as normal. It never approves, reserves or charges anything. Port of src/application/.
 */
class Application {
	/** @var bool Only one Contact Form 7 submission can run per PHP request. */
	private static $submitted_this_request = false;

	/** Same check the site runs in the browser: UK numbers starting 0 or 44. */
	public static function is_uk_mobile( string $v ): bool {
		return (bool) preg_match( '/^(44|0)\d{9,10}$/', (string) preg_replace( '/[\s()+\-]/', '', $v ) );
	}

	/**
	 * Checks rules the JSON schema can't express. Returns problems.
	 *
	 * @param array<string,mixed> $app
	 * @return array<int,array{field:string,message:string}>
	 */
	public static function extra_problems( array $app ): array {
		$problems = array();
		if ( isset( $app['mobile'] ) && ! self::is_uk_mobile( (string) $app['mobile'] ) ) {
			$problems[] = array( 'field' => 'mobile', 'message' => 'Please enter a UK number, like 07700 900123.' );
		}
		if ( isset( $app['trade'] ) && 'Something else' === $app['trade'] && empty( $app['other_trade'] ) ) {
			$problems[] = array( 'field' => 'other_trade', 'message' => 'Please tell us what your trade is.' );
		}
		return $problems;
	}

	/** Link to the website form, prefilled with trade and area, for when sending fails. */
	public static function prefilled_join_url( string $trade, string $area ): string {
		$params = array();
		if ( '' !== $trade && 'Something else' !== $trade ) {
			$params['trade'] = Util::slugify( $trade );
		}
		if ( '' !== $area ) {
			$params['area'] = $area;
		}
		$utm                    = Catalog::utm();
		$utm['utm_campaign']    = 'trader-apply-link';
		return Util::url( Catalog::urls()['joinUs'], array_merge( $params, $utm ), 'apply' );
	}

	/**
	 * Best effort: council district and outcode for the hidden work_district / work_postcode fields.
	 *
	 * @return array{district:string,postcode:string}
	 */
	public static function work_location( string $area ): array {
		$empty = array(
			'district' => '',
			'postcode' => '',
		);
		$api   = (string) Config::get( 'postcodes_api' );
		if ( '' === $api ) {
			return $empty;
		}
		$text = trim( $area );
		$get  = function ( $path ) use ( $api ) {
			$res = wp_remote_get( rtrim( $api, '/' ) . $path, array( 'timeout' => 4 ) );
			if ( is_wp_error( $res ) || 200 !== (int) wp_remote_retrieve_response_code( $res ) ) {
				return null;
			}
			$body = json_decode( (string) wp_remote_retrieve_body( $res ), true );
			return is_array( $body ) ? ( $body['result'] ?? null ) : null;
		};
		if ( preg_match( '/^[a-z]{1,2}\d[a-z\d]?(\s*\d[a-z]{2})?$/i', $text ) ) {
			$compact = (string) preg_replace( '/\s+/', '', $text );
			if ( strlen( $compact ) > 4 ) {
				$r = $get( '/postcodes/' . rawurlencode( $compact ) );
				if ( ! empty( $r['admin_district'] ) ) {
					return array(
						'district' => (string) $r['admin_district'],
						'postcode' => (string) ( $r['outcode'] ?? '' ),
					);
				}
			}
			$r = $get( '/outcodes/' . rawurlencode( $compact ) );
			if ( ! empty( $r['admin_district'] ) && is_array( $r['admin_district'] ) ) {
				return array(
					'district' => (string) $r['admin_district'][0],
					'postcode' => (string) ( $r['outcode'] ?? strtoupper( $compact ) ),
				);
			}
			return $empty;
		}
		$name   = trim( (string) preg_replace( '/,.*$/', '', $text ) );
		$places = $get( '/places?limit=30&q=' . rawurlencode( $name ) );
		$best   = null;
		foreach ( is_array( $places ) ? array_values( $places ) : array() as $i => $p ) {
			if ( ! is_array( $p ) || Util::norm( (string) ( $p['name_1'] ?? '' ) ) !== Util::norm( $name ) ) {
				continue;
			}
			$d = (string) ( ! empty( $p['district_borough'] ) ? $p['district_borough'] : ( $p['county_unitary'] ?? '' ) );
			if ( '' === $d ) {
				continue;
			}
			$rank = ( Util::norm( $d ) === Util::norm( (string) $p['name_1'] ) ? 0 : ( 'London' === ( $p['region'] ?? '' ) ? 1 : 2 ) ) * 100 + $i;
			if ( null === $best || $rank < $best['rank'] ) {
				$best = array(
					'district' => $d,
					'postcode' => (string) ( $p['outcode'] ?? '' ),
					'rank'     => $rank,
				);
			}
		}
		return $best ? array(
			'district' => $best['district'],
			'postcode' => $best['postcode'],
		) : $empty;
	}

	/**
	 * The exact fields the website's form posts to Contact Form 7.
	 *
	 * @param array<string,mixed>                 $app
	 * @param array{district:string,postcode:string} $location
	 * @return array<string,mixed>
	 */
	public static function form_fields( array $app, array $location ): array {
		$cf7    = Catalog::data()['application']['cf7'];
		$fields = array(
			'_wpcf7'                    => (string) $cf7['id'],
			'_wpcf7_version'            => (string) $cf7['version'],
			'_wpcf7_locale'             => (string) $cf7['locale'],
			'_wpcf7_unit_tag'           => (string) $cf7['unitTag'],
			'_wpcf7_container_post'     => (string) $cf7['containerPost'],
			'_wpcf7_posted_data_hash'   => '',
			'_wpcf7_recaptcha_response' => '',
			'trade'                     => $app['trade'],
			'other_trade'               => 'Something else' === $app['trade'] ? (string) ( $app['other_trade'] ?? '' ) : '',
			'area'                      => $app['area'],
			'work_postcode'             => $location['postcode'],
			'work_district'             => $location['district'],
			'full_name'                 => $app['full_name'],
			'mobile'                    => $app['mobile'],
			'email'                     => $app['email'],
			'business_name'             => (string) ( $app['business_name'] ?? '' ),
			'business_type'             => $app['business_type'],
			'company_number'            => (string) ( $app['company_number'] ?? '' ),
			'business_size'             => $app['business_size'],
			'years_trading'             => $app['years_trading'],
			'insurance'                 => $app['insurance'],
			'emergency'                 => $app['emergency'],
			'registrations'             => (string) ( $app['registrations'] ?? '' ),
			'website'                   => (string) ( $app['website'] ?? '' ),
			'heard'                     => (string) ( $app['heard'] ?? '' ),
			'terms_privacy'             => ! empty( $app['agree_terms_privacy'] ) ? '1' : '',
			'checks_ok'                 => ! empty( $app['agree_checks'] ) ? '1' : '',
			'utm_source'                => 'mcp',
			'utm_medium'                => 'ai-assistant',
			'utm_campaign'              => 'trader-application',
		);
		if ( ! empty( $app['marketing_updates'] ) ) {
			$fields['marketing'] = array( 'Send me occasional updates about new areas' );
		}
		return $fields;
	}

	/**
	 * Sends one application. Result statuses: submitted, dry_run, rejected, blocked_as_spam, failed, disabled.
	 *
	 * @param array<string,mixed> $app Validated answers.
	 * @return array<string,mixed>
	 */
	public static function submit( array $app ): array {
		$mode     = Config::get( 'application_mode' );
		$location = self::work_location( (string) $app['area'] );
		if ( 'off' === $mode ) {
			return array(
				'status'   => 'disabled',
				'location' => $location,
				'message'  => 'Submitting applications is turned off on this site.',
			);
		}
		$fields = self::form_fields( $app, $location );
		if ( 'live' !== $mode ) {
			return array(
				'status'   => 'dry_run',
				'location' => $location,
				'fields'   => $fields,
				'message'  => "Dry run: the application was checked but NOT sent. Set TS_MCP_APPLICATION_MODE to 'live' in wp-config.php to send it.",
			);
		}
		if ( ! function_exists( 'wpcf7_contact_form' ) ) {
			return self::failed( $location, 'Contact Form 7 is not active on the site.' );
		}
		$form = wpcf7_contact_form( (int) $fields['_wpcf7'] );
		if ( ! $form ) {
			return self::failed( $location, 'The application form was not found on the site.' );
		}
		if ( self::$submitted_this_request || ( class_exists( 'WPCF7_Submission' ) && \WPCF7_Submission::get_instance() ) ) {
			return self::failed( $location, 'Only one application can be sent per request.' );
		}
		self::$submitted_this_request = true;

		// Contact Form 7 reads $_POST. Swap it in for this one call, and skip only the browser spam
		// check (reCAPTCHA can't run here): rate limits and the confirm step stand in for it.
		$saved_post = $_POST; // phpcs:ignore WordPress.Security.NonceVerification
		$_POST      = wp_slash( $fields ); // phpcs:ignore WordPress.Security.NonceVerification
		add_filter( 'wpcf7_skip_spam_check', '__return_true', 999 );
		try {
			$result = $form->submit();
		} catch ( \Throwable $e ) {
			$result = array(
				'status'  => 'error',
				'message' => 'The form failed: ' . $e->getMessage(),
			);
		} finally {
			remove_filter( 'wpcf7_skip_spam_check', '__return_true', 999 );
			$_POST = $saved_post;
		}

		$status  = (string) ( $result['status'] ?? '' );
		$message = (string) ( $result['message'] ?? '' );
		switch ( $status ) {
			case 'mail_sent':
				return array(
					'status'   => 'submitted',
					'location' => $location,
					'message'  => '' !== $message ? $message : 'Application sent.',
				);
			case 'validation_failed':
			case 'acceptance_missing':
				$invalid = array();
				foreach ( (array) ( $result['invalid_fields'] ?? array() ) as $name => $f ) {
					$invalid[] = array(
						'field'   => (string) $name,
						'message' => (string) ( is_array( $f ) ? ( $f['reason'] ?? '' ) : $f ),
					);
				}
				return array(
					'status'        => 'rejected',
					'location'      => $location,
					'message'       => '' !== $message ? $message : 'The website rejected some answers.',
					'invalidFields' => $invalid,
				);
			case 'spam':
				return array(
					'status'   => 'blocked_as_spam',
					'location' => $location,
					'message'  => 'The website marked this application as spam, so it was not sent.',
				);
			default:
				return self::failed( $location, '' !== $message ? $message : 'Unexpected answer from the form (' . ( '' !== $status ? $status : 'no status' ) . ').' );
		}
	}

	/** @param array{district:string,postcode:string} $location @return array<string,mixed> */
	private static function failed( array $location, string $message ): array {
		return array(
			'status'   => 'failed',
			'location' => $location,
			'message'  => $message . ' The application was not sent.',
		);
	}

	/** For tests. */
	public static function reset(): void {
		self::$submitted_this_request = false;
	}
}
