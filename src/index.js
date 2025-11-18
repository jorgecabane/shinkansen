// función que va a leer la api del proveedor
// input = fecha de la ejecución
// output = data de las transacciones
// "transactions": [
// {
//     "transaction_id": "string",
//     "amount": "decimal",
//     "currency": "string",
//     "status": "string"
//     }
//     ]

// función que va a la bbdd mongo y obtiene la data de las transacciones
// input = fecha de la ejecución
// output = data de las transacciones
// {
// "transaction_id": "string",
// "amount_usd": "decimal",
// "status": "string" // Expected to be "settled"
// }

// función que va a buscar el exchange rate de la moneda de la transacción a USD y cachea por una hora
// input = moneda de la transacción
// output = exchange rate
// 19.55

// función core que va a comparar la data de la api del proveedor con la data de la bbdd mongo
// input = fecha de la ejecución
// llamaría a la función que lee la api del proveedor y la función que lee la bbdd mongo
// output = conciliación de las transacciones del proveedor vs la data de la bbdd mongo

const tolerance = 0.5;

async function core(fecha) {
  const dataProvider = leerApi(fecha);
  const dataMongo = leerMongo(fecha);

  const procesadosBank = {
    valid_transactions: [],
    amount_mismatches: [],
    missing_in_bank: [],
    not_found_in_provider: [],
  }
  
  // partir con la data de mongo
  for (const transaction of dataMongo) {
    if (transaction.status !== "settled") {
      continue;
    }

    // buscar la transacción en la data del provider
    const transactionProvider = dataProvider.find(t => t.transaction_id === transaction.transaction_id);
    if (!transactionProvider) {
        procesadosBank.not_found_in_provider.push({
            transaction_id: transaction.transaction_id,
            amount: transaction.amount,
        });
        continue;
    }

    if (transactionProvider.currency !== "USD") {
        const exchangeRate = buscarExchangeRate(transactionProvider.currency);
        transactionProvider.amount = transactionProvider.amount * exchangeRate;
    }

    // comparar la transacción del provider con la transacción de mongo según la tolerancia definida (0.5 USD)
    if (Math.abs(transactionProvider.amount - transaction.amount) > tolerance) {
        procesadosBank.amount_mismatches.push(
            {
                transaction_id: transaction.transaction_id,
                provider_amount_usd: transactionProvider.amount,
                bank_amount_usd: transaction.amount_usd,
                difference: Math.abs(transactionProvider.amount - transaction.amount_usd)
            });
        continue;
    } else {
        procesadosBank.valid_transactions.push({
            transaction_id: transaction.transaction_id,
            provider_amount_usd: transactionProvider.amount,
            bank_amount_usd: transaction.amount_usd
        });
    }

  }

  // seguir con la data del provider que no haya sido procesada (comparar dataProvider con procesadosBank)
  for (const transaction of dataProvider) {

    // buscar la transcción en procesadosBank ( si existe, entonces continue, si no existe, entonces la agrego como missing in bank)
    const transactionProcessed = procesadosBank.find(t => t.transaction_id === transaction.transaction_id);
    if (transactionProcessed) {
      continue;
    }

    procesadosBank.missing_in_bank.push({
      transaction_id: transaction.transaction_id,
    });
  }

  return procesadosBank;
}

// async que paraleliza llamadas de la function core, con un intervalo de fechas fecha inicio y fecha fin
async function paralelizar(fechaInicio, fechaFin) {
  const intervalos = [];
  for (let i = fechaInicio; i <= fechaFin; i++) {
    intervalos.push(i);
  }

  // llamar a la function core y devolvería un arreglo de objetos con la fecha procesada y dentro de esa fecha, el arreglo de procesadosBank
  const resultados = await Promise.all(intervalos.map(async fecha => {
    const procesadosBank = await core(fecha);
    return { fecha, procesadosBank };
  }));
  return resultados;
}

// llamar a la function paralelizar y devolvería un arreglo de objetos con la fecha procesada y dentro de esa fecha, el arreglo de procesadosBank
const resultados = await paralelizar(fechaInicio, fechaFin);
console.log(resultados);