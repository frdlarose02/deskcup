import * as path from 'node:path';
import {
  App, CfnOutput, DefaultStackSynthesizer, Duration, RemovalPolicy, Stack, Tags,
  aws_apigatewayv2 as api,
  aws_apigatewayv2_integrations as integraciones,
  aws_cloudfront as cdn,
  aws_cloudfront_origins as origenes,
  aws_dynamodb as dynamodb,
  aws_lambda as lambda,
  aws_logs as logs,
  aws_s3 as s3,
  aws_s3_deployment as despliegue,
  aws_ssm as ssm,
} from 'aws-cdk-lib';

const raiz = path.join(import.meta.dirname, '..');
const PREFIJO = '/deskcup';

const app = new App();
// Con `-c cubeta=nombre` la plantilla se publica sin `cdk bootstrap`: los archivos se suben
// a esa cubeta y la pila se crea con CloudFormation.
const cubetaArchivos = app.node.tryGetContext('cubeta');
const pila = new Stack(app, 'Deskcup', {
  description: 'Deskcup: red de cafeterías con mesas para trabajar, pagadas con CoDi',
  ...(cubetaArchivos && {
    synthesizer: new DefaultStackSynthesizer({ fileAssetsBucketName: cubetaArchivos, generateBootstrapVersionRule: false }),
  }),
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: app.node.tryGetContext('region') ?? process.env.CDK_DEFAULT_REGION },
});
Tags.of(pila).add('proyecto', 'deskcup');

// ------------------------------------------------------------------- datos
const texto = (name: string) => ({ name, type: dynamodb.AttributeType.STRING });
const tabla = new dynamodb.Table(pila, 'Tabla', {
  partitionKey: texto('pk'),
  sortKey: texto('sk'),
  billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
  timeToLiveAttribute: 'borrarEn',
  pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
  removalPolicy: RemovalPolicy.RETAIN,
});
tabla.addGlobalSecondaryIndex({ indexName: 'gsi1', partitionKey: texto('gsi1pk'), sortKey: texto('gsi1sk') });

// --------------------------------------------------------------- funciones
const codigo = lambda.Code.fromAsset(path.join(raiz, 'backend'), {
  exclude: ['tests', '**/__pycache__', '.pytest_cache'],
});

// Cada función recibe solo los secretos que usa. Los valores se crean fuera del CDK.
function funcion(id: string, manejador: string, secretos: string[]) {
  const f = new lambda.Function(pila, id, {
    runtime: lambda.Runtime.PYTHON_3_13,
    architecture: lambda.Architecture.ARM_64,
    code: codigo,
    handler: `deskcup.handlers.${manejador}`,
    memorySize: 512,
    timeout: Duration.seconds(25),
    environment: {
      TABLA: tabla.tableName,
      PREFIJO_SECRETOS: PREFIJO,
      DEMO_CENTAVOS: app.node.tryGetContext('demoCentavos'),
      APARTADO_SEG: app.node.tryGetContext('apartadoSeg'),
    },
    logGroup: new logs.LogGroup(pila, `${id}Bitacora`, {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    }),
  });
  for (const nombre of secretos) {
    ssm.StringParameter.fromSecureStringParameterAttributes(pila, `${id}-${nombre}`, {
      parameterName: `${PREFIJO}/${nombre}`,
    }).grantRead(f);
  }
  return f;
}

const consultar = funcion('Consultar', 'consultar', []);
const reservar = funcion('Reservar', 'reservar', ['pey-api-key', 'secreto-pases']);
const webhook = funcion('Webhook', 'webhook', ['pey-webhook-secret']);
const barra = funcion('Barra', 'barra', ['clave-operador', 'secreto-pases']);
const cafeteria = funcion('Cafeteria', 'cafeteria', ['clave-operador', 'pey-api-key']);
tabla.grantReadData(consultar);
for (const f of [reservar, webhook, barra, cafeteria]) tabla.grantReadWriteData(f);

// --------------------------------------------------------------------- API
const http = new api.HttpApi(pila, 'Api', {
  createDefaultStage: false,
  corsPreflight: {
    // Abierto a propósito: la app también se inserta en el sitio WordPress de cada cafetería.
    // No hay cookies; la barra y el panel exigen su clave en un encabezado.
    allowOrigins: ['*'],
    allowMethods: [api.CorsHttpMethod.GET, api.CorsHttpMethod.POST],
    allowHeaders: ['content-type', 'x-clave-operador'],
    maxAge: Duration.hours(1),
  },
});
const etapa = new api.HttpStage(pila, 'Etapa', {
  httpApi: http,
  stageName: '$default',
  autoDeploy: true,
  throttle: { rateLimit: 30, burstLimit: 60 },
});
const { GET, POST } = api.HttpMethod;
const rutas: [api.HttpMethod, string, lambda.Function][] = [
  [GET, '/cafeterias', consultar],
  [GET, '/disponibilidad', consultar],
  [GET, '/cafeterias/{cafe}/dia', consultar],
  [GET, '/socios/{socio}', consultar],
  [POST, '/reservas', reservar],
  [GET, '/reservas/{id}', reservar],
  [POST, '/reservas/{id}/extender', reservar],
  [POST, '/webhooks/pey', webhook],
  [POST, '/cafeterias/{cafe}/barra/validar', barra],
  [POST, '/cafeterias/{cafe}/barra/cafe', barra],
  [POST, '/cafeterias/{cafe}/barra/premio', barra],
  [GET, '/cafeterias/{cafe}/resumen', cafeteria],
  [POST, '/cafeterias/{cafe}/revisiones/{tx}/resolver', cafeteria],
  [POST, '/cafeterias/{cafe}/reservas/{id}/verificar', cafeteria],
];
const integracion = new Map(
  [consultar, reservar, webhook, barra, cafeteria].map((f) => [
    f, new integraciones.HttpLambdaIntegration(`Int${f.node.id}`, f),
  ]),
);
for (const [metodo, ruta, f] of rutas) {
  http.addRoutes({ path: ruta, methods: [metodo], integration: integracion.get(f)! });
}

// --------------------------------------------------------------------- web
const cubeta = new s3.Bucket(pila, 'Web', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  // Sin autoDeleteObjects: esa opción agrega una Lambda en Node y aquí todas son Python.
  removalPolicy: RemovalPolicy.RETAIN,
});
const encabezados = new cdn.ResponseHeadersPolicy(pila, 'Encabezados', {
  securityHeadersBehavior: {
    contentSecurityPolicy: {
      override: true,
      contentSecurityPolicy: [
        "default-src 'self'",
        `connect-src 'self' ${http.apiEndpoint}`,
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' https://cdn.jsdelivr.net/npm/@fontsource/instrument-serif@5/files/",
        "img-src 'self' data:",
        "frame-src https://www.openstreetmap.org",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'self'",
      ].join('; '),
    },
    contentTypeOptions: { override: true },
    referrerPolicy: { referrerPolicy: cdn.HeadersReferrerPolicy.NO_REFERRER, override: true },
    strictTransportSecurity: { accessControlMaxAge: Duration.days(365), override: true },
  },
  customHeadersBehavior: {
    customHeaders: [{ header: 'permissions-policy', value: 'camera=(self), microphone=(), geolocation=(self)', override: true }],
  },
});
const sitio = new cdn.Distribution(pila, 'Sitio', {
  defaultRootObject: 'index.html',
  defaultBehavior: {
    origin: origenes.S3BucketOrigin.withOriginAccessControl(cubeta),
    viewerProtocolPolicy: cdn.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    responseHeadersPolicy: encabezados,
  },
});
new despliegue.BucketDeployment(pila, 'Publicar', {
  destinationBucket: cubeta,
  distribution: sitio,
  sources: [
    despliegue.Source.asset(path.join(raiz, 'web')),
    despliegue.Source.jsonData('config.json', { api: http.apiEndpoint }),
  ],
});

new CfnOutput(pila, 'SitioUrl', { value: `https://${sitio.distributionDomainName}` });
new CfnOutput(pila, 'ApiUrl', { value: http.apiEndpoint });
new CfnOutput(pila, 'WebhookUrl', { value: `${http.apiEndpoint}/webhooks/pey`, description: 'URL que se registra en el portal de Pey' });
etapa.node.addDependency(http);
