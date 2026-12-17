const cron = require('node-cron');
const { checkInventoryChanges } = require('./inventory-history');
const { logError } = require('./error-logger');

let task = null;

function startInventoryScheduler() {
  if (task) return task;

  task = cron.schedule('0 * * * *', async () => {
    try {
      console.log('Running automatic inventory check...');

      const report = await checkInventoryChanges();

      console.log('Variants monitored:', report.variantsMonitored);
      console.log('Inventory changes:', report.changes.length);

      for (const change of report.changes) {
        console.log(
          change.type,
          change.product,
          change.variant,
          change.quantity
        );
      }
    } catch (error) {
      logError(error, {
        method: 'SCHEDULED',
        path: '/inventory-monitor'
      });
      console.error('Inventory monitoring failed:', error.message);
    }
  }, {
    timezone: 'America/Los_Angeles',
    noOverlap: true
  });

  console.log('Automatic inventory scheduler ready: Every hour');

  return task;
}

module.exports = { startInventoryScheduler };
