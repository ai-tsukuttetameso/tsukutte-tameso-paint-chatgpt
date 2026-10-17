(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height, LIMIT = 30;
  const names = { pen:'ペン', eraser:'消しゴム', line:'直線', rect:'四角', ellipse:'丸・楕円', fill:'塗りつぶし' };
  const tips = { pen:'ドラッグして、自由に線を描けます', eraser:'ドラッグしたところを白く消します', line:'始点から終点までドラッグして直線を描きます', rect:'対角の角までドラッグして四角を描きます', ellipse:'対角の角までドラッグして丸・楕円を描きます', fill:'同じ色でつながった領域をクリックして塗ります' };
  const colors = [['#303b45','すみ色'],['#737e85','グレー'],['#eb625a','赤'],['#f39850','オレンジ'],['#f5cc58','黄色'],['#77ad77','緑'],['#55aea6','青緑'],['#639bc7','青'],['#8a7bc0','紫'],['#db86a5','ピンク'],['#ffffff','白'],['#c1c8cc','薄いグレー'],['#f2b4ae','薄い赤'],['#f8d4af','薄いオレンジ'],['#f8e7a8','薄い黄色'],['#c8dfb9','薄い緑'],['#b5ded5','薄い青緑'],['#bad8ec','薄い青'],['#d2c9e7','薄い紫'],['#efd0dd','薄いピンク']];
  let tool = 'pen', color = '#303b45', width = 4, stroke = null, busy = true;
  let history = [], cursor = 0, revision = 0, savedRevision = -1, pendingSave = false, db = null, storageError = false, noticeTimer;
  function white() { ctx.fillStyle = '#fff'; ctx.fillRect(0,0,W,H); }
  white();
  function pixels() { return ctx.getImageData(0,0,W,H); }
  function same(a,b) { const x = new Uint32Array(a.data.buffer), y = new Uint32Array(b.data.buffer); for(let i=0;i<x.length;i++) if(x[i]!==y[i]) return false; return true; }
  function controls() {
    $('undo').disabled = busy || !!stroke || cursor === 0;
    $('redo').disabled = busy || !!stroke || cursor >= history.length-1;
    for(const id of ['new','open','save']) $(id).disabled = busy || !!stroke;
    canvas.classList.toggle('busy',busy);
  }
  function status(text,error=false) { $('save-status').textContent=text; $('save-status').classList.toggle('error',error); }
  function notify(message,error=false) { clearTimeout(noticeTimer); $('notice').textContent=message; $('notice').classList.toggle('error',error); $('notice').hidden=false; noticeTimer=setTimeout(()=>{$('notice').hidden=true;},error?10000:4000); }
  function storageFailed() { storageError=true; pendingSave=false; status('自動保存できません',true); notify('このブラウザーに自動保存できません。絵を残すには「PNG保存」を使ってください。',true); }
  function autosave() {
    revision++; pendingSave=true;
    if(!db || storageError) { if(storageError) status('自動保存できません',true); return; }
    status('保存しています…');
    const at = revision;
    canvas.toBlob(blob=>{
      if(at!==revision) return;
      if(!blob) {storageFailed(); return;}
      try {
        const tx=db.transaction('drawings','readwrite');
        tx.objectStore('drawings').put(blob,'current');
        tx.oncomplete=()=>{savedRevision=at;if(at===revision){pendingSave=false;status('ブラウザーに保存済み');}};
        tx.onerror=tx.onabort=()=>{if(!storageError)storageFailed();};
      } catch {storageFailed();}
    },'image/png');
  }
  function commit() {
    const next=pixels();
    if(same(next,history[cursor])) {controls();return;}
    history=history.slice(0,cursor+1);history.push(next);
    if(history.length>LIMIT+1)history.shift();cursor=history.length-1;
    controls();autosave();
  }
  function undo() {if(busy||stroke||cursor===0)return;ctx.putImageData(history[--cursor],0,0);controls();autosave();}
  function redo() {if(busy||stroke||cursor>=history.length-1)return;ctx.putImageData(history[++cursor],0,0);controls();autosave();}
  function chooseTool(next) {
    if(stroke||busy)return;tool=next;
    document.querySelectorAll('[data-tool]').forEach(b=>{const on=b.dataset.tool===tool;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
    $('tool-name').textContent=names[tool];$('selected-icon').firstElementChild.setAttribute('href','#i-'+tool);$('instruction').textContent=tips[tool];
    canvas.style.cursor=tool==='fill'?'cell':'crosshair';
    $('width').disabled=tool==='fill';
    document.querySelectorAll('[data-width]').forEach(b=>b.disabled=tool==='fill');
  }
  function chooseColor(next) {
    color=next.toLowerCase();$('color').value=color;$('current-color').style.background=color;$('color-dot').style.background=color;$('color-value').textContent=color.toUpperCase();
    document.querySelectorAll('.swatch').forEach(b=>{const on=b.dataset.color===color;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
  }
  function chooseWidth(next) {width=Number(next);$('width').value=width;$('width-value').textContent=width+' px';document.querySelectorAll('[data-width]').forEach(b=>{const on=Number(b.dataset.width)===width;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});}
  colors.forEach(([hex,label])=>{const b=document.createElement('button');b.type='button';b.className='swatch';b.dataset.color=hex;b.style.setProperty('--swatch',hex);b.title=label;b.setAttribute('aria-label',label);b.addEventListener('click',()=>chooseColor(hex));$('palette').append(b);});
  document.querySelectorAll('[data-tool]').forEach(b=>b.addEventListener('click',()=>chooseTool(b.dataset.tool)));
  document.querySelectorAll('[data-width]').forEach(b=>b.addEventListener('click',()=>chooseWidth(b.dataset.width)));
  $('color').addEventListener('input',e=>chooseColor(e.target.value));$('width').addEventListener('input',e=>chooseWidth(e.target.value));chooseColor(color);chooseWidth(width);
  function point(e) {const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};}
  function setupStroke() {ctx.strokeStyle=stroke.color;ctx.fillStyle=stroke.color;ctx.lineWidth=stroke.width;ctx.lineCap='round';ctx.lineJoin='round';}
  function shape(p) {
    ctx.putImageData(history[cursor],0,0);setupStroke();ctx.beginPath();const s=stroke.start;
    if(stroke.tool==='line'){ctx.moveTo(s.x,s.y);ctx.lineTo(p.x,p.y);}
    if(stroke.tool==='rect')ctx.rect(Math.min(s.x,p.x),Math.min(s.y,p.y),Math.abs(p.x-s.x),Math.abs(p.y-s.y));
    if(stroke.tool==='ellipse')ctx.ellipse((s.x+p.x)/2,(s.y+p.y)/2,Math.abs(p.x-s.x)/2,Math.abs(p.y-s.y)/2,0,0,Math.PI*2);
    ctx.stroke();
  }
  function freeMove(p) {
    setupStroke();const prev=stroke.last,mid={x:(prev.x+p.x)/2,y:(prev.y+p.y)/2};
    ctx.beginPath();ctx.moveTo(stroke.mid.x,stroke.mid.y);ctx.quadraticCurveTo(prev.x,prev.y,mid.x,mid.y);ctx.stroke();stroke.last=p;stroke.mid=mid;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(busy||stroke||e.button!==0)return;e.preventDefault();const p=point(e);
    if(tool==='fill'){flood(Math.floor(p.x),Math.floor(p.y));commit();return;}
    canvas.setPointerCapture(e.pointerId);
    stroke={id:e.pointerId,tool,color:tool==='eraser'?'#ffffff':color,width,start:p,last:p,mid:p};controls();
    if(tool==='pen'||tool==='eraser'){setupStroke();ctx.beginPath();ctx.arc(p.x,p.y,width/2,0,Math.PI*2);ctx.fill();}
  });
  canvas.addEventListener('pointermove',e=>{
    if(!stroke||e.pointerId!==stroke.id)return;e.preventDefault();
    if(stroke.tool==='pen'||stroke.tool==='eraser'){const events=e.getCoalescedEvents?.()||[];for(const sample of events.length?events:[e])freeMove(point(sample));}
    else shape(point(e));
  });
  function finish(e,cancel=false) {
    if(!stroke||e.pointerId!==stroke.id)return;
    if(cancel)ctx.putImageData(history[cursor],0,0);
    else if(stroke.tool==='pen'||stroke.tool==='eraser'){freeMove(point(e));setupStroke();ctx.beginPath();ctx.moveTo(stroke.mid.x,stroke.mid.y);ctx.lineTo(stroke.last.x,stroke.last.y);ctx.stroke();}
    else shape(point(e));
    const id=stroke.id;stroke=null;if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    if(cancel)controls();else commit();
  }
  canvas.addEventListener('pointerup',e=>finish(e));canvas.addEventListener('pointercancel',e=>finish(e,true));
  canvas.addEventListener('lostpointercapture',e=>{if(stroke&&e.pointerId===stroke.id)finish(e,true);});
  window.addEventListener('blur',()=>{if(stroke){ctx.putImageData(history[cursor],0,0);const id=stroke.id;stroke=null;if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);controls();}});
  function flood(x,y) {
    if(x<0||y<0||x>=W||y>=H)return;
    const img=pixels(), data=new Uint32Array(img.data.buffer), target=data[y*W+x];
    const r=parseInt(color.slice(1,3),16),g=parseInt(color.slice(3,5),16),b=parseInt(color.slice(5,7),16);
    const bytes=new Uint8ClampedArray([r,g,b,255]);const replacement=new Uint32Array(bytes.buffer)[0];
    if(target===replacement)return;
    const stack=[x,y];
    while(stack.length){const sy=stack.pop(),sx=stack.pop();let left=sx;while(left>=0&&data[sy*W+left]===target)left--;left++;
      let above=false,below=false;
      for(let px=left;px<W&&data[sy*W+px]===target;px++){
        data[sy*W+px]=replacement;
        if(sy>0){const match=data[(sy-1)*W+px]===target;if(match&&!above)stack.push(px,sy-1);above=match;}
        if(sy<H-1){const match=data[(sy+1)*W+px]===target;if(match&&!below)stack.push(px,sy+1);below=match;}
      }
    }ctx.putImageData(img,0,0);
  }
  function isBlank(){const data=history[cursor].data;for(let i=0;i<data.length;i+=4)if(data[i]!==255||data[i+1]!==255||data[i+2]!==255)return false;return true;}
  function confirmChange(title,text,action){return new Promise(resolve=>{const d=$('confirm-dialog');$('dialog-title').textContent=title;$('dialog-text').textContent=text;d.querySelector('[value="ok"]').textContent=action;d.addEventListener('close',()=>resolve(d.returnValue==='ok'),{once:true});d.showModal();});}
  $('new').addEventListener('click',async()=>{if(busy||stroke)return;if(!isBlank()&&!await confirmChange('新しい絵を描きますか？','今の絵を白紙に戻します。残したい場合は、先にPNG保存してください。','白紙にする'))return;white();commit();notify('新しいキャンバスを用意しました。');});
  $('undo').addEventListener('click',undo);$('redo').addEventListener('click',redo);
  $('open').addEventListener('click',()=>{$('image-input').value='';$('image-input').click();});
  $('image-input').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file||busy||stroke)return;
    if(!['image/png','image/jpeg'].includes(file.type)){notify('PNGまたはJPEG画像を選んでください。',true);return;}
    if(file.size>25*1024*1024){notify('画像が大きすぎます。25MB以下の画像を選んでください。',true);return;}
    busy=true;controls();let url;
    try{
      url=URL.createObjectURL(file);const img=new Image();img.src=url;await img.decode();
      if(img.naturalWidth*img.naturalHeight>40000000)throw new Error('large');
      if(!isBlank()&&!await confirmChange('画像を開きますか？','今の絵を選んだ画像に置き換えます。「元に戻す」で戻せます。','画像を開く'))return;
      white();const scale=Math.min(W/img.naturalWidth,H/img.naturalHeight,1),dw=img.naturalWidth*scale,dh=img.naturalHeight*scale;
      ctx.drawImage(img,(W-dw)/2,(H-dh)/2,dw,dh);commit();notify('画像を開きました。この上から描き足せます。');
    }catch(err){notify(err.message==='large'?'画像の解像度が大きすぎます。4,000万画素以下の画像を選んでください。':'画像を読み込めませんでした。PNGまたはJPEGの画像を選び直してください。',true);}
    finally{if(url)URL.revokeObjectURL(url);busy=false;controls();}
  });
  function savePNG(){if(busy||stroke)return;canvas.toBlob(blob=>{if(!blob){notify('PNGを作成できませんでした。もう一度お試しください。',true);return;}const url=URL.createObjectURL(blob),a=document.createElement('a'),now=new Date();a.href=url;a.download='つくってためそ_ペイント_ChatGPT版_'+now.getFullYear()+String(now.getMonth()+1).padStart(2,'0')+String(now.getDate()).padStart(2,'0')+'_'+String(now.getHours()).padStart(2,'0')+String(now.getMinutes()).padStart(2,'0')+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);notify('PNGのダウンロードを開始しました。');},'image/png');}
  $('save').addEventListener('click',savePNG);
  document.addEventListener('keydown',e=>{
    if($('confirm-dialog').open||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName))return;
    const key=e.key.toLowerCase();if(e.ctrlKey||e.metaKey){if(['z','y','s'].includes(key)){e.preventDefault();if(key==='s')savePNG();else if(key==='y'||e.shiftKey)redo();else undo();}return;}
    const keys={b:'pen',e:'eraser',l:'line',r:'rect',o:'ellipse',f:'fill'};if(keys[key])chooseTool(keys[key]);
  });
  window.addEventListener('beforeunload',e=>{if(stroke||pendingSave&&!storageError){e.preventDefault();e.returnValue='';}});
  // IndexedDB stores only the latest local PNG; no network calls are made.
  async function initialize(){
    controls();
    try{
      db=await new Promise((resolve,reject)=>{const req=indexedDB.open('otegaru-paint',1);let done=false;const timeout=setTimeout(()=>{done=true;reject(new Error('timeout'));},4000);req.onupgradeneeded=()=>req.result.createObjectStore('drawings');req.onsuccess=()=>{clearTimeout(timeout);if(done){req.result.close();return;}resolve(req.result);};req.onerror=()=>{clearTimeout(timeout);reject(req.error);};req.onblocked=()=>{clearTimeout(timeout);done=true;reject(new Error('blocked'));};});
      db.onversionchange=()=>{db.close();storageFailed();};
      const blob=await new Promise((resolve,reject)=>{const req=db.transaction('drawings').objectStore('drawings').get('current');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
      if(blob){const url=URL.createObjectURL(blob);try{const img=new Image();img.src=url;await img.decode();if(img.naturalWidth!==W||img.naturalHeight!==H)throw new Error('size');white();ctx.drawImage(img,0,0);status('前回の絵を復元しました');}catch{white();storageFailed();notify('前回の絵を復元できませんでした。PNG保存した画像があれば開き直してください。',true);}finally{URL.revokeObjectURL(url);}}
      else status('ブラウザー内に自動保存');
    }catch{storageFailed();}
    history=[pixels()];cursor=0;busy=false;controls();
  }
  initialize();
})();
