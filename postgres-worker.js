import { workerData } from 'node:worker_threads';
import pg from 'pg';

const {port,signal,connectionString}=workerData;
const client=new pg.Client({connectionString,connectionTimeoutMillis:8000,statement_timeout:12000});
const connected=client.connect().then(()=>null,error=>error);
port.on('message',async ({sql,args})=>{
  let response;
  try {
    const connectionError=await connected;
    if(connectionError) throw connectionError;
    const result=await client.query(sql,args);
    response={rows:result.rows || [],rowCount:result.rowCount};
  } catch(error) {response={error:error.message,code:error.code};}
  port.postMessage(response);
  Atomics.store(signal,0,1);
  Atomics.notify(signal,0);
});
