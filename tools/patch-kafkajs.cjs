const fs = require('node:fs');
const path = require('node:path');
const packagePath = require.resolve('kafkajs/package.json');
if (require(packagePath).version !== '2.2.4') throw new Error('Unsupported KafkaJS version for request-queue fix');
const file = path.join(path.dirname(packagePath), 'src/network/requestQueue/index.js');
const original = `      if (this.pending.length > 0) {
        scheduleAt = scheduleAt > 0 ? scheduleAt : CHECK_PENDING_REQUESTS_INTERVAL
      }
      this.throttleCheckTimeoutId = setTimeout(() => {`;
const fixed = `      if (this.pending.length > 0) {
        scheduleAt = scheduleAt > 0 ? scheduleAt : CHECK_PENDING_REQUESTS_INTERVAL
      } else if (scheduleAt <= 0) {
        return
      }
      this.throttleCheckTimeoutId = setTimeout(() => {`;
const source = fs.readFileSync(file, 'utf8');
if (!source.includes(fixed)) {
  if (!source.includes(original) || source.split(original).length !== 2) throw new Error('KafkaJS request-queue source does not match expected version');
  fs.writeFileSync(file, source.replace(original, fixed));
}
