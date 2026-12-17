const cron = require('node-cron');
const fs = require('fs');
const path = require('path');
const { generateDailyReport } = require('./reports');
const { logError } = require('./error-logger');

let scheduler = null;

function startScheduler() {
  if (scheduler) return scheduler;

  scheduler = cron.schedule('0 6 * * *', async () => {
    try {
      console.log('Generating scheduled business report...');

      const report = await generateDailyReport();

      const date = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Los_Angeles',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());

      const folder = path.resolve(
        __dirname, '../../data/reports'
      );

      fs.mkdirSync(folder, {recursive: true});

      const file = path.join(folder, date + '.json');

      fs.writeFileSync(
        file + '.tmp',
        JSON.stringify(report, null, 2)
      );

      fs.renameSync(file + '.tmp', file);

      console.log('Daily business report saved:', date);

    } catch (error) {
      logError(error, {
        method: 'SCHEDULED',
        path: '/daily-report'
      });
      console.error('Scheduled report failed:', error.message);
    }
  }, {
    timezone: 'America/Los_Angeles',
    noOverlap: true
  });

  console.log('Daily scheduler ready: 6:00 AM Pacific');

  return scheduler;
}

module.exports = { startScheduler };
