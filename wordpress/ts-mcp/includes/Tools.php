<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The MCP tools. Definitions (names, descriptions, schemas, annotations) come from data/tools.json,
 * which is generated from the Node server, and the answers here are ports of src/tools and src/application.
 */
class Tools {
	const REVIEW_NOTE = 'Applying happens on the website, and every application is reviewed by the Trusted Services team. Nothing is reserved until then.';

	const APPLICATION_TOOLS = array( 'get_trader_application_questions', 'submit_trader_application' );

	/** Tool definitions this site offers. Application tools are left out when TS_MCP_APPLICATION_MODE is off. @return array<int,array<string,mixed>> */
	public static function definitions(): array {
		$defs = Catalog::tool_definitions()['tools'] ?? array();
		if ( 'off' === Config::get( 'application_mode' ) ) {
			$defs = array_values(
				array_filter(
					$defs,
					function ( $t ) {
						return ! in_array( $t['name'], self::APPLICATION_TOOLS, true );
					}
				)
			);
		}
		return $defs;
	}

	/** @return array<string,mixed>|null */
	public static function definition( string $name ): ?array {
		foreach ( self::definitions() as $t ) {
			if ( $t['name'] === $name ) {
				return $t;
			}
		}
		return null;
	}

	/**
	 * Runs a tool with already validated arguments and returns its structured result.
	 *
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	public static function call( string $name, array $args ): array {
		switch ( $name ) {
			case 'list_trades_and_areas':
				return array(
					'trades'         => array_map(
						function ( $t ) {
							return $t['label'];
						},
						Catalog::trades()
					),
					'areasWithPages' => Catalog::data()['pageDistricts'],
				);
			case 'check_trade_availability':
				return self::check_trade_availability( (string) $args['trade'], (string) $args['area'] );
			case 'get_membership_details':
				return self::membership_details();
			case 'find_local_traders':
				return self::find_local_traders( (string) $args['trade'], (string) $args['area'], (int) ( $args['limit'] ?? 5 ) );
			case 'get_trader_application_questions':
				return array(
					'joinUrl'   => Catalog::urls()['joinUs'],
					'questions' => Catalog::data()['application']['questions'],
				);
			case 'submit_trader_application':
				return self::submit_trader_application( $args );
		}
		throw new \InvalidArgumentException( 'Unknown tool' );
	}

	public static function apply_url( string $trade_slug ): string {
		return Util::url( Catalog::urls()['joinUs'], array_merge( array( 'trade' => $trade_slug ), Catalog::utm() ), 'apply' );
	}

	/** @return array<string,mixed> */
	public static function check_trade_availability( string $trade_input, string $area_input ): array {
		$join  = Catalog::urls()['joinUs'];
		$trade = Catalog::resolve_trade( $trade_input );
		if ( ! $trade ) {
			return array(
				'status'      => 'unknown_trade',
				'message'     => sprintf( '"%s" isn\'t one of the trades Trusted Services covers. Pick one of the suggestions, or apply on the website under "Something else".', $trade_input ),
				'suggestions' => Catalog::suggest_trades( $trade_input ),
				'applyUrl'    => $join,
			);
		}
		$apply = self::apply_url( $trade['slug'] );
		$area  = Districts::resolve( $area_input );
		if ( 'error' === $area['status'] ) {
			return array(
				'status'   => 'lookup_failed',
				'trade'    => $trade['label'],
				'area'     => array( 'input' => $area_input ),
				'message'  => sprintf( 'We couldn\'t look up "%s" just now. Try a postcode, or check on the website.', $area_input ),
				'applyUrl' => $apply,
			);
		}
		if ( 'not_found' === $area['status'] ) {
			return array(
				'status'  => 'unknown_area',
				'trade'   => $trade['label'],
				'area'    => array( 'input' => $area_input ),
				'message' => sprintf( 'We couldn\'t find a UK place called "%s". Try a town, London borough or postcode.', $area_input ),
			);
		}
		$area_out = array(
			'input'    => $area_input,
			'district' => $area['district'],
		);
		if ( ! empty( $area['otherDistricts'] ) ) {
			$area_out['otherDistricts'] = $area['otherDistricts'];
		}
		$where = self::where( $area_input, $area['district'] );
		$other = ! empty( $area['otherDistricts'] )
			? sprintf( ' If you meant a different %s, ask again with its postcode or council (%s).', trim( $area_input ), implode( ', ', $area['otherDistricts'] ) )
			: '';

		try {
			$taken = Spot::is_taken( $trade, $area['district'] );
		} catch ( \RuntimeException $e ) {
			return array(
				'status'   => 'lookup_failed',
				'trade'    => $trade['label'],
				'area'     => $area_out,
				'message'  => sprintf( 'We couldn\'t check %s in %s just now. You can still check and apply on the website.', $trade['label'], $where ),
				'applyUrl' => $apply,
			);
		}
		if ( $taken ) {
			return array(
				'status'      => 'taken',
				'trade'       => $trade['label'],
				'area'        => $area_out,
				'applyUrl'    => $apply,
				'waitingList' => true,
				'message'     => sprintf( '%s in %s already has a Trusted Services pro. You can apply to join the waiting list and the team will be in touch if it frees up. %s%s', $trade['label'], $where, self::REVIEW_NOTE, $other ),
			);
		}
		return array(
			'status'      => 'available',
			'trade'       => $trade['label'],
			'area'        => $area_out,
			'applyUrl'    => $apply,
			'waitingList' => false,
			'message'     => sprintf( '%s in %s is available: there\'s one spot per trade per area and nobody holds it yet. %s%s', $trade['label'], $where, self::REVIEW_NOTE, $other ),
		);
	}

	/** @return array<string,mixed> */
	public static function find_local_traders( string $trade_input, string $area_input, int $limit = 5 ): array {
		$urls        = Catalog::urls();
		$request_url = $urls['findALocalPro'];
		$trade       = Catalog::resolve_trade( $trade_input );
		if ( ! $trade ) {
			return array(
				'status'      => 'unknown_trade',
				'traders'     => array(),
				'requestUrl'  => $request_url,
				'message'     => sprintf( '"%s" isn\'t a trade we list. Pick one of the suggestions, or send a request and we\'ll find someone.', $trade_input ),
				'suggestions' => Catalog::suggest_trades( $trade_input ),
			);
		}
		$base = array(
			'trade'      => $trade['label'],
			'requestUrl' => $request_url,
		);
		if ( ! empty( $trade['hubPath'] ) ) {
			$base['tradePageUrl'] = rtrim( $urls['site'], '/' ) . $trade['hubPath'];
		}
		$area = Districts::resolve( $area_input );
		if ( 'ok' !== $area['status'] ) {
			return array_merge(
				$base,
				array(
					'status'  => 'error' === $area['status'] ? 'lookup_failed' : 'unknown_area',
					'area'    => array( 'input' => $area_input ),
					'traders' => array(),
					'message' => 'error' === $area['status']
						? sprintf( 'We couldn\'t look up "%s" just now. Try a postcode, or send a request on the website.', $area_input )
						: sprintf( 'We couldn\'t find a UK place called "%s". Try a town, London borough or postcode.', $area_input ),
				)
			);
		}
		$cap      = max( 1, min( $limit > 0 ? $limit : 5, (int) Catalog::data()['maxResults'] ) );
		$district = strtolower( $area['district'] );
		$matches  = array_values(
			array_filter(
				Catalog::listable(),
				function ( $l ) use ( $trade, $district ) {
					return $l['trade'] === $trade['slug'] && strtolower( $l['district'] ) === $district;
				}
			)
		);
		usort(
			$matches,
			function ( $a, $b ) {
				return strcasecmp( $a['businessName'], $b['businessName'] );
			}
		);
		$traders = array_map(
			function ( $l ) use ( $trade ) {
				return array(
					'businessName' => $l['businessName'],
					'trade'        => $trade['label'],
					'area'         => isset( $l['areaName'] ) ? $l['areaName'] : $l['district'],
					'profileUrl'   => $l['pageUrl'],
				);
			},
			array_slice( $matches, 0, $cap )
		);
		$where    = self::where( $area_input, $area['district'] );
		$area_out = array(
			'input'    => $area_input,
			'district' => $area['district'],
		);
		if ( ! $traders ) {
			return array_merge(
				$base,
				array(
					'status'  => 'none_found',
					'area'    => $area_out,
					'traders' => array(),
					'message' => sprintf( 'There\'s no approved %s listed for %s yet. Send a request on the website and Trusted Services will try to help.', strtolower( $trade['label'] ), $where ),
				)
			);
		}
		return array_merge(
			$base,
			array(
				'status'  => 'found',
				'area'    => $area_out,
				'traders' => $traders,
				'message' => sprintf(
					'Approved %s for %s: %s. Contact details are on their Trusted Services page.',
					strtolower( $trade['label'] ),
					$where,
					implode(
						', ',
						array_map(
							function ( $t ) {
								return $t['businessName'];
							},
							$traders
						)
					)
				),
			)
		);
	}

	/** @return array<string,mixed> */
	public static function membership_details(): array {
		$m       = Catalog::data()['membership'];
		$sources = $m['sources'];
		$utm     = array_merge( Catalog::utm(), array( 'utm_campaign' => 'membership-details' ) );
		$out     = array(
			'checkedOn' => $m['checkedOn'],
			'sourceUrl' => $sources['joinUs'],
		);
		foreach ( array( 'price', 'term', 'includes', 'exclusivity', 'coverage', 'eligibility', 'checks', 'steps', 'notGuaranteed' ) as $k ) {
			$out[ $k ] = $m[ $k ];
		}
		$out['applyUrl'] = Util::url( Catalog::urls()['joinUs'], $utm, 'apply' );
		$out['links']    = array(
			'howWeCheckTradespeople' => $sources['howWeCheck'],
			'traderTerms'            => $sources['traderTerms'],
			'termsAndConditions'     => $sources['termsAndConditions'],
			'privacyPolicy'          => $sources['privacy'],
			'contact'                => $sources['contact'],
		);
		return $out;
	}

	/** @param array<string,mixed> $args @return array<string,mixed> */
	public static function submit_trader_application( array $args ): array {
		$confirmed = ! empty( $args['confirmed'] );
		unset( $args['confirmed'] );
		$problems = Application::extra_problems( $args );
		if ( $problems ) {
			return array(
				'status'   => 'needs_input',
				'message'  => 'Some answers are missing or not valid. Ask the trader for these, one at a time.',
				'problems' => $problems,
			);
		}
		if ( empty( $args['agree_terms_privacy'] ) || empty( $args['agree_checks'] ) ) {
			return array(
				'status'  => 'needs_input',
				'message' => 'The trader must agree to the Trader Terms and Privacy policy and to ID, insurance and registration checks before an application can be sent. Ask them; if they say no, do not submit.',
			);
		}
		$fallback = Application::prefilled_join_url( (string) $args['trade'], (string) $args['area'] );

		if ( ! $confirmed ) {
			$slot = 'Something else' === $args['trade'] ? null : self::check_trade_availability( (string) $args['trade'], (string) $args['area'] );
			$summary = $args;
			unset( $summary['agree_terms_privacy'], $summary['agree_checks'] );
			$out = array(
				'status'     => 'needs_confirmation',
				'message'    => 'Read this summary back to the trader. If they confirm it is correct, call submit_trader_application again with the same answers and confirmed=true.'
					. ( $slot && 'taken' === $slot['status'] ? sprintf( ' Note: %s in %s already has a Trusted Services pro, so this would join the waiting list.', $args['trade'], $args['area'] ) : '' ),
				'summary'    => $summary,
				'areaStatus' => $slot ? $slot['status'] : 'lookup_failed',
			);
			if ( $slot && ! empty( $slot['area']['district'] ) ) {
				$out['district'] = $slot['area']['district'];
			}
			return $out;
		}

		$result = Application::submit( $args );
		if ( 'submitted' === $result['status'] ) {
			$result['nextSteps'] = 'The Trusted Services team will review the application and contact the trader. Nothing is approved or charged yet.';
		} elseif ( 'dry_run' === $result['status'] ) {
			$result['nextSteps'] = 'Nothing was sent.';
		} else {
			$result['nextSteps']   = 'Nothing was sent. The trader can apply on the website instead: ' . $fallback;
			$result['fallbackUrl'] = $fallback;
		}
		return $result;
	}

	private static function where( string $input, string $district ): string {
		return strtolower( $district ) === strtolower( trim( $input ) ) ? $district : trim( $input ) . ' (' . $district . ')';
	}
}
