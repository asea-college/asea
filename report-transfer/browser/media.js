/* PDF presentation pages stay in this browser. */
(() => {
  'use strict';
  const api=window.EditorRuntime, urls=new Map();
  let pdfjs;
  async function library() {
    if(!pdfjs)pdfjs=import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs').then(m=>{
      m.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs';return m;
    });
    return pdfjs;
  }
  api.mediaPageURL=(id,page)=>urls.get(id+':'+page)||new URL('presentation-page/'+id+'/'+page+'.png',api.root).href;
  async function hydrate(meta) {
    for(let i=0;i<meta.pages.length;i++) {
      const key=meta.id+':'+i;if(urls.has(key))continue;
      const blob=await api.get('media-page:'+key);if(blob)urls.set(key,URL.createObjectURL(blob));
    }
    return meta;
  }
  async function importPDF(data) {
    if(!/\.pdf$/i.test(data.name))throw Error('PPTX 원본 변환에는 설치된 PowerPoint가 필요합니다. F2+T에서 PDF로 변환한 뒤 웹에서 불러와 주세요.');
    const bytes=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0));
    if(bytes.length>100000000)throw Error('100MB 이하의 PDF를 선택해 주세요.');
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const id=[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
    const existing=await api.get('media:'+id);if(existing)return hydrate(existing);
    const doc=await (await library()).getDocument({data:bytes}).promise;
    try {
      if(doc.numPages>300)throw Error('300페이지 이하의 발표 자료를 선택해 주세요.');
      const pages=[];
      for(let number=1;number<=doc.numPages;number++) {
        const page=await doc.getPage(number),base=page.getViewport({scale:96/72});
        const viewport=page.getViewport({scale:96/72*Math.min(2,2048/Math.max(base.width,base.height))});
        const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PDF 페이지 변환 실패')),'image/png'));
        await api.put('media-page:'+id+':'+(number-1),blob);
        urls.set(id+':'+(number-1),URL.createObjectURL(blob));pages.push({width:base.width,height:base.height});
        canvas.width=canvas.height=0;page.cleanup();
      }
      const meta={recordType:'media',ok:true,id,name:data.name,kind:'pdf',pages,hasAnimations:false,nativeAvailable:false};
      await api.put('media:'+id,meta);return meta;
    } finally {await doc.destroy();}
  }
  window.ReportTransferMedia={async request(name,url,data) {
    if(name==='presentation-import')return importPDF(data);
    if(name==='presentation-files')return {files:(await api.all()).filter(v=>v.recordType==='media')};
    const meta=await api.get('media:'+url.searchParams.get('id'));
    if(!meta)throw Error('발표 자료를 찾지 못했습니다.');return hydrate(meta);
  }};
})();
