"""Crea en el DynamoDB simulado la misma tabla que define el CDK."""
import boto3


def crear(nombre="deskcup"):
    texto = lambda n: {"AttributeName": n, "AttributeType": "S"}
    llave = lambda h, r: [{"AttributeName": h, "KeyType": "HASH"}, {"AttributeName": r, "KeyType": "RANGE"}]
    boto3.client("dynamodb").create_table(
        TableName=nombre, BillingMode="PAY_PER_REQUEST",
        AttributeDefinitions=[texto(n) for n in ("pk", "sk", "gsi1pk", "gsi1sk")],
        KeySchema=llave("pk", "sk"),
        GlobalSecondaryIndexes=[{
            "IndexName": "gsi1", "KeySchema": llave("gsi1pk", "gsi1sk"),
            "Projection": {"ProjectionType": "ALL"},
        }],
    )
