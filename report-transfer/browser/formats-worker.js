/* The exact native DOCX/HWP/HWPX engine, executed in an isolated WebAssembly worker. */
const ROOT = new URL('../',self.location.href);
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.29.0/full/';
let ready, chain=Promise.resolve();
async function initialize() {
  self.postMessage({progress:'파일 변환기 준비 중 · 처음 한 번만 라이브러리를 불러옵니다.'});
  importScripts(PYODIDE+'pyodide.js');
  const py=await loadPyodide({indexURL:PYODIDE});
  await py.loadPackage(['lxml','typing-extensions','pillow']);
  for(const name of ['python_docx-1.2.0-py3-none-any.whl','python_hwpx-6.12.0-py3-none-any.whl']) {
    const response=await fetch(new URL('browser/vendor/'+name,ROOT));
    if(!response.ok)throw Error('문서 변환 라이브러리를 불러오지 못했습니다.');
    py.unpackArchive(await response.arrayBuffer(),'zip',{extractDir:'/home/pyodide/vendor'});
  }
  for(const name of ['document_formats.py','web_formats.py']) {
    const response=await fetch(new URL('browser/python/'+name,ROOT));
    if(!response.ok)throw Error('파일 변환기 소스를 불러오지 못했습니다.');
    py.FS.writeFile('/home/pyodide/'+name,await response.text());
  }
  await py.runPythonAsync('import web_formats');
  self.postMessage({progress:'파일 변환기 준비 완료'});
  return py;
}
self.onmessage=({data:message})=>{
  chain=chain.catch(()=>{}).then(async()=>{
    try {
      const py=await (ready||(ready=initialize().catch(error=>{ready=null;throw error;})));
      py.globals.set('_web_request',JSON.stringify(message));
      const value=JSON.parse(await py.runPythonAsync('web_formats.request(_web_request)'));
      self.postMessage({id:message.id,value});
    }catch(error){self.postMessage({id:message.id,error:String(error.message||error)});}
  });
};
