import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
const dir = homedir() + '/.android/count-upload';
const store = dir + '/count.p12';
const alias = 'count';
if (process.argv[2] === 'create') {
  mkdirSync(dir, { mode: 0o700 });
  const password = randomBytes(32).toString('hex');
  writeFileSync(dir + '/password', password, { mode: 0o600, flag: 'wx' });
  execFileSync('keytool', ['-genkeypair','-storetype','PKCS12','-keystore',store,'-alias',alias,
    '-storepass:env','COUNT_PASSWORD','-keyalg','RSA','-keysize','4096','-validity','10000',
    '-dname','CN=COUNT Upload'], { env: {...process.env, COUNT_PASSWORD:password}, stdio:'inherit' });
} else if (process.argv[2] === 'bundle') {
  execFileSync('npm',['run','android:sync'],{stdio:'inherit'});
  const password = readFileSync(dir + '/password','utf8').trim();
  execFileSync('./gradlew',['bundleRelease','assembleRelease'], {cwd:'android',stdio:'inherit', env:{...process.env, COUNT_KEYSTORE_FILE:store,
    COUNT_KEYSTORE_PASSWORD:password, COUNT_KEY_ALIAS:alias, COUNT_KEY_PASSWORD:password}});
}
