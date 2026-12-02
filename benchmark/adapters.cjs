const adapters = {
  pino: (sink) => {
    const logger = require('pino')({ base: null }, sink);
    return { log: (message, fields) => fields ? logger.info(fields, message) : logger.info(message) };
  },
  winston: (sink) => {
    const { createLogger, format, transports } = require('winston');
    const logger = createLogger({
      format: format.combine(format.timestamp(), format.json()),
      transports: [new transports.Stream({ stream: sink })],
    });
    return { log: (message, fields) => logger.info(message, fields), close: () => logger.close() };
  },
  bunyan: (sink) => {
    const logger = require('bunyan').createLogger({ name: 'benchmark', stream: sink });
    return { log: (message, fields) => fields ? logger.info(fields, message) : logger.info(message) };
  },
  log4js: (sink) => {
    const log4js = require('log4js');
    log4js.configure({
      appenders: { benchmark: {
        type: { configure: () => (event) => sink.write(JSON.stringify(event)) },
      } },
      categories: { default: { appenders: ['benchmark'], level: 'info' } },
    });
    const logger = log4js.getLogger();
    return {
      log: (message, fields) => fields ? logger.info(message, fields) : logger.info(message),
      close: () => new Promise((resolve, reject) => log4js.shutdown(error => error ? reject(error) : resolve())),
    };
  },
  roarr: (sink) => {
    process.env.ROARR_LOG = 'true';
    const { Roarr, ROARR } = require('roarr');
    ROARR.write = (message) => sink.write(message);
    return { log: (message, fields) => fields ? Roarr.info(fields, message) : Roarr.info(message) };
  },
  bole: (sink) => {
    const bole = require('bole').default;
    bole.output({ level: 'info', stream: sink });
    const logger = bole('benchmark');
    return { log: (message, fields) => fields ? logger.info({ ...fields, message }) : logger.info(message) };
  },
  tslog: (sink) => {
    const { Logger } = require('tslog');
    const logger = new Logger({ type: 'hidden' });
    logger.attachTransport({ format: 'json', write: (_record, line) => { sink.write(line); } });
    return { log: (message, fields) => fields ? logger.info(message, fields) : logger.info(message) };
  },
  loglevel: () => {
    const logger = require('loglevel');
    logger.setLevel('info', false);
    return {
      log: (message, fields) => fields ? logger.info(message, fields) : logger.info(message),
      output: 'Console text',
    };
  },
  signale: (sink) => {
    const { Signale } = require('signale');
    const logger = new Signale({ stream: sink });
    return {
      log: (message, fields) => fields ? logger.info(message, fields) : logger.info(message),
      output: 'Formatted text',
    };
  },
};

module.exports = adapters;
