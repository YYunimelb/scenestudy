(() => {
  const fileInput = document.getElementById('progressFile');
  document.getElementById('exportProgress').addEventListener('click', () => {
    const backup = {format:'SceneStudy-progress',version:1,exportedAt:new Date().toISOString(),state};
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `SceneStudy-progress-${new Date().toISOString().slice(0,10)}.json`;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    showToast('已导出进度，请把文件保存在“文件”App 中');
  });
  document.getElementById('restoreProgress').addEventListener('click',()=>fileInput.click());
  fileInput.addEventListener('change',async()=>{
    const file = fileInput.files[0];
    if(!file)return;
    try {
      if(file.size>12_000_000)throw new Error('备份文件过大');
      const backup=JSON.parse(await file.text());
      if(backup.format!=='SceneStudy-progress'||backup.version!==1||!Array.isArray(backup.state?.cards)||!Array.isArray(backup.state?.reviews))throw new Error('请选择 SceneStudy 导出的进度文件');
      const incoming=backup.state;
      if(incoming.cards.length>20000||incoming.cards.some(c=>!c||typeof c.phrase!=='string'||!c.phrase.trim()))throw new Error('备份内容不完整');
      const currentByPhrase=new Map(state.cards.map(c=>[c.phrase.toLowerCase(),c]));
      const merged=incoming.cards.map(raw=>{
        const restored=makeCard(raw),current=currentByPhrase.get(restored.phrase.toLowerCase());
        return current&&Number(current.lastReview)>Number(restored.lastReview)?current:restored;
      });
      const next={...state,cards:reconcileCards(merged,state.cards),reviews:[...new Map([...incoming.reviews,...state.reviews].map(r=>[`${r.cardId}:${r.time}`,r])).values()]};
      // Write before replacing the in-memory state, so storage failures keep current progress.
      localStorage.setItem(STORAGE_KEY,JSON.stringify(next));
      state=next;
      navigate('home');
      showToast('进度已恢复，已掌握的词不会重新出现');
    } catch(error) {showToast(error instanceof SyntaxError?'备份文件格式不正确':error.message);}
    finally {fileInput.value='';}
  });
})();
