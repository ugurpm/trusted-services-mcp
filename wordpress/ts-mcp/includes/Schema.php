<?php
namespace TS_MCP;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Validates tool arguments against the tool's JSON Schema (the subset the tools use:
 * type, enum, minLength, maxLength, pattern, format=email, minimum, maximum, required, default).
 * Strings are trimmed first, like the Node server's zod .trim().
 */
class Schema {
	/**
	 * @param mixed               $args
	 * @param array<string,mixed> $schema
	 * @return array{0:array<string,mixed>,1:array<int,array{field:string,message:string}>} [cleaned args, problems]
	 */
	public static function validate( $args, array $schema ): array {
		if ( null === $args ) {
			$args = array();
		}
		if ( ! is_array( $args ) || ( $args && array_keys( $args ) === range( 0, count( $args ) - 1 ) ) ) {
			return array( array(), array( array( 'field' => '', 'message' => 'Arguments must be an object.' ) ) );
		}
		$props    = isset( $schema['properties'] ) && is_array( $schema['properties'] ) ? $schema['properties'] : array();
		$required = isset( $schema['required'] ) ? (array) $schema['required'] : array();
		$clean    = array();
		$problems = array();

		foreach ( $props as $name => $p ) {
			if ( ! array_key_exists( $name, $args ) || null === $args[ $name ] ) {
				if ( array_key_exists( 'default', $p ) ) {
					$clean[ $name ] = $p['default'];
				} elseif ( in_array( $name, $required, true ) ) {
					$problems[] = array( 'field' => $name, 'message' => 'Required.' );
				}
				continue;
			}
			$value = $args[ $name ];
			$error = self::check( $value, $p );
			if ( null !== $error ) {
				$problems[] = array( 'field' => $name, 'message' => $error );
				continue;
			}
			$clean[ $name ] = $value;
		}
		return array( $clean, $problems );
	}

	/** Returns an error message, or null when valid. Normalises $value in place. @param mixed $value */
	private static function check( &$value, array $p ): ?string {
		$type = $p['type'] ?? null;
		switch ( $type ) {
			case 'string':
				if ( ! is_string( $value ) ) {
					return 'Must be text.';
				}
				$value = trim( $value );
				$len   = function_exists( 'mb_strlen' ) ? mb_strlen( $value, 'UTF-8' ) : strlen( $value );
				if ( isset( $p['minLength'] ) && $len < $p['minLength'] ) {
					return 0 === $len ? 'Required.' : sprintf( 'Must be at least %d characters.', $p['minLength'] );
				}
				if ( isset( $p['maxLength'] ) && $len > $p['maxLength'] ) {
					return sprintf( 'Must be at most %d characters.', $p['maxLength'] );
				}
				if ( isset( $p['format'] ) && 'email' === $p['format'] && ! filter_var( $value, FILTER_VALIDATE_EMAIL ) ) {
					return 'Must be a valid email address.';
				}
				if ( isset( $p['pattern'] ) && ! preg_match( '~' . str_replace( '~', '\~', $p['pattern'] ) . '~iu', $value ) ) {
					return 'Invalid format.';
				}
				break;
			case 'integer':
				if ( ! is_int( $value ) && ! ( is_float( $value ) && floor( $value ) === $value ) ) {
					return 'Must be a whole number.';
				}
				$value = (int) $value;
				break;
			case 'number':
				if ( ! is_int( $value ) && ! is_float( $value ) ) {
					return 'Must be a number.';
				}
				break;
			case 'boolean':
				if ( ! is_bool( $value ) ) {
					return 'Must be true or false.';
				}
				break;
		}
		if ( isset( $p['enum'] ) && ! in_array( $value, $p['enum'], true ) ) {
			return 'Must be one of: ' . implode( ', ', $p['enum'] ) . '.';
		}
		if ( isset( $p['minimum'] ) && is_numeric( $value ) && $value < $p['minimum'] ) {
			return sprintf( 'Must be at least %s.', $p['minimum'] );
		}
		if ( isset( $p['maximum'] ) && is_numeric( $value ) && $value > $p['maximum'] ) {
			return sprintf( 'Must be at most %s.', $p['maximum'] );
		}
		return null;
	}
}
