const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({
  expect:{timeout:20000},testDir:__dirname,testMatch:'*.spec.cjs',workers:1,timeout:180000,
  use:{baseURL:'http://127.0.0.1:48731',viewport:{width:1440,height:1000},
    launchOptions:process.env.REPORT_TRANSFER_CHROME?{executablePath:process.env.REPORT_TRANSFER_CHROME}:{}},
  webServer:{stdout:'ignore',stderr:'ignore',cwd:require('node:path').resolve(__dirname,'../..'),command:'python scripts/serve-test.py',url:'http://127.0.0.1:48731/report-transfer/',reuseExistingServer:false,timeout:15000},
});
