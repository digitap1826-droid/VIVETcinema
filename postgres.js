import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';

// Keep the existing transaction callbacks synchronous across both database adapters.
export function connectPostgres(connectionString) {
  const {port1,port2}=new MessageChannel();
  const signal=new Int32Array(new SharedArrayBuffer(4));
  const worker=new Worker(new URL('./postgres-worker.js',import.meta.url),{
    workerData:{connectionString,port:port2,signal},transferList:[port2]
  });
  worker.unref();
  port1.unref();
  function query(sql,args=[]) {
    Atomics.store(signal,0,0);
    port1.postMessage({sql,args});
    if (Atomics.wait(signal,0,0,25000)==='timed-out') {
      console.error('PostgreSQL request timed out.');
      process.exit(1);
    }
    const {message}=receiveMessageOnPort(port1);
    if (message.error) throw Object.assign(new Error(message.error),{code:message.code});
    return message;
  }
  return {
    exec:query,
    prepare(sql) {
      let index=0;
      const statement=sql.replace(/\?/g,()=>'$'+(++index)).replace(/\browid\b/g,'id');
      return {
        get:(...args)=>query(statement,args).rows[0],
        all:(...args)=>query(statement,args).rows,
        run:(...args)=>({changes:query(statement,args).rowCount})
      };
    }
  };
}
