<?php
/**
 * Plugin Name:       Deskcup Reservas
 * Description:       Las mesas para trabajar de tu cafetería, reservadas por hora y pagadas con CoDi desde tu propio sitio.
 * Version:           1.0.0
 * Requires at least: 6.5
 * Requires PHP:      7.4
 * Author:            Equipo Deskcup
 * Text Domain:       deskcup-reservas
 *
 * El plugin no guarda llaves de Pey ni datos bancarios: los cobros los genera el
 * servidor de Deskcup y el dinero llega directo a la cuenta del negocio.
 */

defined( 'ABSPATH' ) || exit;

const DESKCUP_VERSION = '1.0.0';
const DESKCUP_MODULO  = 'deskcup-reservas-widget';

/** Dirección del API sin diagonal final, o cadena vacía si no está configurada. */
function deskcup_api() {
	return untrailingslashit( (string) get_option( 'deskcup_api', '' ) );
}

/** Consulta el API desde el servidor. Devuelve un arreglo o WP_Error. */
function deskcup_consultar( $ruta, $clave = '' ) {
	$respuesta = wp_safe_remote_get(
		deskcup_api() . $ruta,
		array(
			'timeout' => 10,
			'headers' => $clave ? array( 'x-clave-operador' => $clave ) : array(),
		)
	);
	if ( is_wp_error( $respuesta ) ) {
		return $respuesta;
	}
	$datos = json_decode( wp_remote_retrieve_body( $respuesta ), true );
	if ( 200 !== wp_remote_retrieve_response_code( $respuesta ) || ! is_array( $datos ) ) {
		$mensaje = is_array( $datos ) && isset( $datos['error'] ) ? $datos['error'] : __( 'El servidor de Deskcup no respondió como se esperaba.', 'deskcup-reservas' );
		return new WP_Error( 'deskcup', $mensaje );
	}
	return $datos;
}

// ------------------------------------------------------------ sitio público

/** Salida común del shortcode [deskcup_reservas cafe="…"] y del bloque. */
function deskcup_mostrar( $atributos ) {
	$atributos = shortcode_atts( array( 'cafe' => '' ), $atributos, 'deskcup_reservas' );
	if ( ! deskcup_api() ) {
		return current_user_can( 'manage_options' )
			? '<p>' . esc_html__( 'Deskcup: falta configurar la dirección del API en Deskcup > Ajustes. Solo tú ves este aviso.', 'deskcup-reservas' ) . '</p>'
			: '';
	}
	wp_enqueue_style( 'deskcup-identidad', plugins_url( 'assets/identidad.css', __FILE__ ), array(), DESKCUP_VERSION );
	wp_enqueue_script_module( DESKCUP_MODULO );
	$cafe = $atributos['cafe'] ? $atributos['cafe'] : get_option( 'deskcup_cafe', '' );
	return sprintf(
		'<deskcup-app api="%s"%s></deskcup-app>',
		esc_url( deskcup_api() ),
		$cafe ? ' cafe="' . esc_attr( $cafe ) . '"' : ''
	);
}

add_action(
	'init',
	function () {
		wp_register_script_module( DESKCUP_MODULO, plugins_url( 'assets/deskcup-app.js', __FILE__ ), array(), DESKCUP_VERSION );
		add_shortcode( 'deskcup_reservas', 'deskcup_mostrar' );

		wp_register_script(
			'deskcup-bloque',
			plugins_url( 'bloque/editor.js', __FILE__ ),
			array( 'wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components' ),
			DESKCUP_VERSION,
			true
		);
		register_block_type( __DIR__ . '/bloque', array( 'render_callback' => 'deskcup_mostrar' ) );
	}
);

// ------------------------------------------------------------ administración

add_action(
	'admin_menu',
	function () {
		add_menu_page( 'Deskcup', 'Deskcup', 'manage_options', 'deskcup', 'deskcup_pagina_reservas', 'dashicons-coffee', 56 );
		add_submenu_page( 'deskcup', __( 'Reservas de hoy', 'deskcup-reservas' ), __( 'Reservas de hoy', 'deskcup-reservas' ), 'manage_options', 'deskcup', 'deskcup_pagina_reservas' );
		add_submenu_page( 'deskcup', __( 'Ajustes de Deskcup', 'deskcup-reservas' ), __( 'Ajustes', 'deskcup-reservas' ), 'manage_options', 'deskcup-ajustes', 'deskcup_pagina_ajustes' );
	}
);

add_action(
	'admin_init',
	function () {
		register_setting( 'deskcup', 'deskcup_api', array( 'sanitize_callback' => 'deskcup_limpiar_api' ) );
		register_setting( 'deskcup', 'deskcup_cafe', array( 'sanitize_callback' => 'sanitize_key' ) );
		register_setting( 'deskcup', 'deskcup_clave', array( 'sanitize_callback' => 'deskcup_limpiar_clave' ) );
	}
);

function deskcup_limpiar_api( $valor ) {
	$valor = untrailingslashit( esc_url_raw( trim( (string) $valor ), array( 'https', 'http' ) ) );
	$local = in_array( wp_parse_url( $valor, PHP_URL_HOST ), array( 'localhost', '127.0.0.1' ), true );
	if ( $valor && ! $local && 'https' !== wp_parse_url( $valor, PHP_URL_SCHEME ) ) {
		add_settings_error( 'deskcup_api', 'https', __( 'La dirección del API debe empezar con https://', 'deskcup-reservas' ) );
		return get_option( 'deskcup_api', '' );
	}
	return $valor;
}

/** La clave nunca se vuelve a mostrar: dejar el campo vacío conserva la anterior. */
function deskcup_limpiar_clave( $valor ) {
	$valor = sanitize_text_field( (string) $valor );
	return '' === $valor ? get_option( 'deskcup_clave', '' ) : $valor;
}

function deskcup_pagina_ajustes() {
	$catalogo = deskcup_api() ? deskcup_consultar( '/cafeterias' ) : null;
	?>
	<div class="wrap">
		<h1><?php esc_html_e( 'Ajustes de Deskcup', 'deskcup-reservas' ); ?></h1>
		<?php settings_errors(); ?>
		<form method="post" action="options.php">
			<?php settings_fields( 'deskcup' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><label for="deskcup_api"><?php esc_html_e( 'Dirección del API', 'deskcup-reservas' ); ?></label></th>
					<td>
						<input type="url" class="regular-text code" id="deskcup_api" name="deskcup_api" value="<?php echo esc_attr( deskcup_api() ); ?>" placeholder="https://…" required>
						<p class="description"><?php esc_html_e( 'Es el valor ApiUrl que aparece al desplegar Deskcup.', 'deskcup-reservas' ); ?></p>
					</td>
				</tr>
				<?php if ( $catalogo && ! is_wp_error( $catalogo ) ) : ?>
				<tr>
					<th scope="row"><label for="deskcup_cafe"><?php esc_html_e( 'Tu cafetería', 'deskcup-reservas' ); ?></label></th>
					<td>
						<select id="deskcup_cafe" name="deskcup_cafe">
							<option value=""><?php esc_html_e( 'Mostrar toda la red', 'deskcup-reservas' ); ?></option>
							<?php foreach ( $catalogo['cafeterias'] as $cafe ) : ?>
								<option value="<?php echo esc_attr( $cafe['id'] ); ?>" <?php selected( get_option( 'deskcup_cafe' ), $cafe['id'] ); ?>><?php echo esc_html( $cafe['nombre'] . ', ' . $cafe['colonia'] ); ?></option>
							<?php endforeach; ?>
						</select>
					</td>
				</tr>
				<?php endif; ?>
				<tr>
					<th scope="row"><label for="deskcup_clave"><?php esc_html_e( 'Clave de tu cafetería', 'deskcup-reservas' ); ?></label></th>
					<td>
						<input type="password" class="regular-text" id="deskcup_clave" name="deskcup_clave" value="" autocomplete="new-password" placeholder="<?php echo get_option( 'deskcup_clave' ) ? esc_attr__( 'Guardada', 'deskcup-reservas' ) : ''; ?>">
						<p class="description"><?php esc_html_e( 'Opcional. Sirve para ver las reservas de hoy sin salir de WordPress.', 'deskcup-reservas' ); ?></p>
					</td>
				</tr>
			</table>
			<?php submit_button( __( 'Guardar ajustes', 'deskcup-reservas' ) ); ?>
		</form>
		<?php if ( is_wp_error( $catalogo ) ) : ?>
			<div class="notice notice-error inline"><p><?php echo esc_html( sprintf( /* translators: %s: detalle */ __( 'No pudimos conectar con el API: %s', 'deskcup-reservas' ), $catalogo->get_error_message() ) ); ?></p></div>
		<?php elseif ( $catalogo ) : ?>
			<h2><?php esc_html_e( 'Conectado con Deskcup', 'deskcup-reservas' ); ?></h2>
			<p><?php esc_html_e( 'Agrega el bloque Deskcup Reservas a una página, o pega este código:', 'deskcup-reservas' ); ?> <code>[deskcup_reservas]</code></p>
		<?php endif; ?>
	</div>
	<?php
}

function deskcup_pagina_reservas() {
	$clave = (string) get_option( 'deskcup_clave', '' );
	$cafe  = (string) get_option( 'deskcup_cafe', '' );
	$zona  = new DateTimeZone( 'America/Mexico_City' );
	$hora  = static function ( $epoch ) use ( $zona ) {
		return wp_date( 'H:i', (int) $epoch, $zona );
	};
	$estados = array(
		'pagada'   => __( 'Pagada', 'deskcup-reservas' ),
		'apartada' => __( 'Esperando pago', 'deskcup-reservas' ),
		'vencida'  => __( 'Venció sin pago', 'deskcup-reservas' ),
		'revision' => __( 'En revisión', 'deskcup-reservas' ),
	);
	echo '<div class="wrap"><h1>' . esc_html__( 'Reservas de hoy', 'deskcup-reservas' ) . '</h1>';
	if ( ! deskcup_api() || ! $clave || ! $cafe ) {
		printf(
			'<p>%s <a href="%s">%s</a></p></div>',
			esc_html__( 'Para ver tus reservas falta la dirección del API, tu cafetería y su clave.', 'deskcup-reservas' ),
			esc_url( admin_url( 'admin.php?page=deskcup-ajustes' ) ),
			esc_html__( 'Ir a Ajustes', 'deskcup-reservas' )
		);
		return;
	}
	$panel = deskcup_consultar( '/cafeterias/' . rawurlencode( $cafe ) . '/resumen', $clave );
	if ( is_wp_error( $panel ) ) {
		echo '<div class="notice notice-error inline"><p>' . esc_html( $panel->get_error_message() ) . '</p></div></div>';
		return;
	}
	if ( $panel['revisiones'] ) {
		echo '<div class="notice notice-warning inline"><p>' . esc_html( sprintf( /* translators: %d: número de pagos */ _n( '%d pago necesita revisión en el panel de Deskcup.', '%d pagos necesitan revisión en el panel de Deskcup.', count( $panel['revisiones'] ), 'deskcup-reservas' ), count( $panel['revisiones'] ) ) ) . '</p></div>';
	}
	printf(
		'<p>%s</p>',
		esc_html( sprintf( /* translators: 1: monto, 2: horas */ __( 'Cobrado con CoDi: $%1$s MXN. Horas de mesa: %2$s.', 'deskcup-reservas' ), number_format_i18n( $panel['cobradoCentavos'] / 100, 2 ), number_format_i18n( $panel['horasMesa'], 1 ) ) )
	);
	echo '<table class="widefat striped"><thead><tr>';
	foreach ( array( __( 'Horario', 'deskcup-reservas' ), __( 'Mesa', 'deskcup-reservas' ), __( 'Nombre', 'deskcup-reservas' ), __( 'Estado', 'deskcup-reservas' ), __( 'Monto', 'deskcup-reservas' ), __( 'Referencia', 'deskcup-reservas' ) ) as $titulo ) {
		echo '<th scope="col">' . esc_html( $titulo ) . '</th>';
	}
	echo '</tr></thead><tbody>';
	foreach ( $panel['reservas'] as $r ) {
		printf(
			'<tr><td>%s a %s</td><td>%s</td><td>%s</td><td>%s</td><td>$%s</td><td>%s</td></tr>',
			esc_html( $hora( $r['desde'] ) ),
			esc_html( $hora( $r['hasta'] ) ),
			esc_html( $r['mesa'] ),
			esc_html( $r['nombre'] ),
			esc_html( isset( $estados[ $r['estado'] ] ) ? $estados[ $r['estado'] ] : $r['estado'] ),
			esc_html( number_format_i18n( $r['centavos'] / 100, 2 ) ),
			esc_html( $r['folio'] )
		);
	}
	if ( ! $panel['reservas'] ) {
		echo '<tr><td colspan="6">' . esc_html__( 'Todavía no hay reservas para hoy.', 'deskcup-reservas' ) . '</td></tr>';
	}
	echo '</tbody></table></div>';
}
