import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';

const run=promisify(execFile);
const escape=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function receiptHtml(order,text,image,trackingUrl){
  const brand=image('/blush-theory.svg');
  return `<!doctype html><meta charset="utf-8"><title>The Blush Theory receipt</title>
<style>
  @page{size:A4;margin:18mm}body{font:14px/1.5 Arial,sans-serif;color:#321726;max-width:680px;margin:auto;padding:12px}
  h1{font:700 25px Georgia,serif}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
  .item{border-bottom:1px solid #eddce1;padding:10px 0;break-inside:avoid}
</style>
<h1>${brand?`<img src="${escape(brand)}" alt="" width="48" height="48" style="vertical-align:middle;margin-right:10px">`:''}The Blush Theory</h1>
${order.lines.map(line=>{
  const photo=image(line.image);
  return `<div class="item">${photo?`<img src="${escape(photo)}" alt="" width="70" style="vertical-align:middle;margin-right:10px">`:''}<strong>${escape(line.name)}</strong>${line.description?`<p>${escape(line.description)}</p>`:''}</div>`;
}).join('')}
<pre>${escape(text)}</pre>
${trackingUrl?`<a style="display:inline-block;background:#681d3a;color:#fff;padding:10px 16px;border-radius:8px" href="${escape(trackingUrl)}">Track order</a>`:''}`;
}

export async function receiptPdf(markup,chromium){
  const dir=await mkdtemp(join(tmpdir(),'blush-receipt-'));
  try{
    const html=join(dir,'receipt.html');
    const pdf=join(dir,'receipt.pdf');
    await writeFile(html,markup);
    await run(chromium,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-pdf-header-footer',
      '--user-data-dir='+join(dir,'chrome'),'--print-to-pdf='+pdf,pathToFileURL(html).href],{timeout:25000});
    return await readFile(pdf);
  }finally{await rm(dir,{recursive:true,force:true});}
}
