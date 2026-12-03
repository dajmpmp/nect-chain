(() => {
  'use strict';
  const COLS=6, ROWS=12, EMPTY=0, COLORS=[1,2,3,4];
  const palette={1:'#ff637d',2:'#ffd35e',3:'#53dba5',4:'#68a7ff'};
  const boardCanvas=document.getElementById('board'), ctx=boardCanvas.getContext('2d');
  const nextCanvas=document.getElementById('next'), nctx=nextCanvas.getContext('2d');
  const timeEl=document.getElementById('time'), scoreEl=document.getElementById('score'), bestEl=document.getElementById('best-chain');
  const overlay=document.getElementById('overlay'), titleEl=document.getElementById('overlay-title'), copyEl=document.getElementById('overlay-copy'), startButton=document.getElementById('start-button');
  let board=emptyBoard(), active=null, nextPair=null, running=false, score=0, bestChain=0, seconds=60, lastTick=0, fallTimer=0, fallMs=700, lockTimer=0, resolution=null, soundOn=true, audio=null;
  let cell=40, boardW=240, boardH=480;
  const emptyBoard=()=>Array.from({length:ROWS},()=>Array(COLS).fill(EMPTY));
  function resize(){
    const width=Math.max(150,Math.floor(boardCanvas.clientWidth||300));
    const dpr=Math.min(window.devicePixelRatio||1,2); boardW=width; cell=width/COLS; boardH=cell*ROWS;
    boardCanvas.width=Math.round(width*dpr); boardCanvas.height=Math.round(boardH*dpr); ctx.setTransform(dpr,0,0,dpr,0,0);
    nextCanvas.width=Math.round(110*dpr);nextCanvas.height=Math.round(110*dpr);nctx.setTransform(dpr,0,0,dpr,0,0);draw();drawNext();
  }
  function randomColor(){return COLORS[Math.floor(Math.random()*COLORS.length)];}
  // Smart random: mostly uniform random; occasionally favors a color already in a small cluster,
  // preserving randomness while making player-created chains more attainable.
  function createPair(){
    const counts=[0,0,0,0,0];
    for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)if(board[y][x])counts[board[y][x]]++;
    const color=(Math.random()<.30)?weightedColor(counts):randomColor();
    return {colors:[color,randomColor()]};
  }
  function weightedColor(counts){
    let choices=[];for(let c=1;c<=4;c++)for(let i=0;i<Math.max(1,Math.min(5,counts[c]));i++)choices.push(c);
    return choices[Math.floor(Math.random()*choices.length)]||randomColor();
  }
  function spawn(){
    if(!nextPair)nextPair=createPair();
    const colors=nextPair.colors; nextPair=createPair(); drawNext();
    active={x:2,y:0,colors:colors.slice(),rot:0};fallTimer=0;lockTimer=0;
    if(!valid(active)){endGame(false);return false;}return true;
  }
  // rot 0: child above pivot; 1 right; 2 below; 3 left
  function childPosition(p){const offsets=[[0,-1],[1,0],[0,1],[-1,0]][p.rot];return {x:p.x+offsets[0],y:p.y+offsets[1]};}
  function valid(p){const child=childPosition(p);return [[p.x,p.y],[child.x,child.y]].every(([x,y])=>x>=0&&x<COLS&&y>=0&&y<ROWS&&board[y][x]===EMPTY);}
  function move(dx,dy){if(!running||resolution)return false;const candidate={...active,x:active.x+dx,y:active.y+dy};if(valid(candidate)){active=candidate;draw();return true;}return false;}
  function rotate(){if(!running||resolution)return;for(const kick of [0,-1,1,-2,2]){const p={...active,rot:(active.rot+1)%4,x:active.x+kick};if(valid(p)){active=p;draw();return;}}}
  function lock(){if(!active||!running)return;const child=childPosition(active);board[active.y][active.x]=active.colors[0];board[child.y][child.x]=active.colors[1];active=null;draw();resolveBoard(0);}
  function findGroups(grid){
    const seen=Array.from({length:ROWS},()=>Array(COLS).fill(false)),groups=[];
    for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){
      const color=grid[y][x];if(!color||seen[y][x])continue;
      const stack=[[x,y]],group=[];seen[y][x]=true;
      while(stack.length){const [cx,cy]=stack.pop();group.push([cx,cy]);for(const [nx,ny] of [[cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]])if(nx>=0&&nx<COLS&&ny>=0&&ny<ROWS&&!seen[ny][nx]&&grid[ny][nx]===color){seen[ny][nx]=true;stack.push([nx,ny]);}}
      if(group.length>=4)groups.push(group);
    }return groups;
  }
  function resolveBoard(chain){
    if(!running)return;const groups=findGroups(board);if(!groups.length){if(!spawn())return;draw();return;}
    chain++;bestChain=Math.max(bestChain,chain);bestEl.textContent=bestChain;
    let cleared=0;for(const group of groups){cleared+=group.length;for(const [x,y] of group)board[y][x]=EMPTY;}
    const chainMultiplier=1+(chain-1)*0.75;
    const gained=Math.round(cleared*10*chainMultiplier+Math.max(0,cleared-4)*5);
    score+=gained;scoreEl.textContent=score.toLocaleString();
    showChain(chain,cleared,gained);playPop(chain);
    resolution={until:performance.now()+240,chain};draw();
  }
  function settle(){
    for(let x=0;x<COLS;x++){let write=ROWS-1;for(let y=ROWS-1;y>=0;y--)if(board[y][x]){const c=board[y][x];board[y][x]=EMPTY;board[write][x]=c;write--;}}
    const chain=resolution?.chain||0;resolution=null;draw();resolveBoard(chain);
  }
  function showChain(chain,count,gained){const el=document.getElementById('chain-flash');el.textContent=chain>1?`${chain} CHAIN! +${gained}`:`${count} CLEAR! +${gained}`;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');}
  function playPop(chain){if(!soundOn)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.value=420+chain*100;gain.gain.setValueAtTime(.08,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.18);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+.18);}catch(_){}}
  function drawBlob(target,x,y,size,color,ghost=false){const r=size*.43;target.save();target.globalAlpha=ghost?.35:1;target.shadowColor=color;target.shadowBlur=ghost?0:8;target.fillStyle=color;target.beginPath();target.arc(x+size/2,y+size/2,r,0,Math.PI*2);target.fill();target.shadowBlur=0;target.fillStyle='#ffffff';target.globalAlpha=ghost?.16:.34;target.beginPath();target.arc(x+size*.36,y+size*.34,size*.09,0,Math.PI*2);target.fill();target.restore();}
  function draw(){
    if(!ctx)return;ctx.clearRect(0,0,boardW,boardH);ctx.fillStyle='#111a33';ctx.fillRect(0,0,boardW,boardH);
    ctx.strokeStyle='#263252';ctx.lineWidth=1;for(let x=1;x<COLS;x++){ctx.beginPath();ctx.moveTo(x*cell,0);ctx.lineTo(x*cell,boardH);ctx.stroke();}for(let y=1;y<ROWS;y++){ctx.beginPath();ctx.moveTo(0,y*cell);ctx.lineTo(boardW,y*cell);ctx.stroke();}
    for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)if(board[y][x])drawBlob(ctx,x*cell,y*cell,cell,palette[board[y][x]]);
    if(active){let ghost={...active};while(valid({...ghost,y:ghost.y+1}))ghost.y++;const gc=childPosition(ghost);drawBlob(ctx,ghost.x*cell,ghost.y*cell,cell,palette[ghost.colors[0]],true);drawBlob(ctx,gc.x*cell,gc.y*cell,cell,palette[ghost.colors[1]],true);const c=childPosition(active);drawBlob(ctx,active.x*cell,active.y*cell,cell,palette[active.colors[0]]);drawBlob(ctx,c.x*cell,c.y*cell,cell,palette[active.colors[1]]);}
  }
  function drawNext(){if(!nctx)return;nctx.clearRect(0,0,110,110);nctx.fillStyle='#141b34';nctx.fillRect(0,0,110,110);if(!nextPair)return;drawBlob(nctx,29,25,48,palette[nextPair.colors[0]]);drawBlob(nctx,29,65,48,palette[nextPair.colors[1]]);}
  function start(){board=emptyBoard();score=0;bestChain=0;seconds=60;running=true;active=null;resolution=null;fallMs=700;timeEl.textContent='60';scoreEl.textContent='0';bestEl.textContent='0';document.querySelector('.timer-card').classList.remove('urgent');document.getElementById('status-label').textContent='PLAYING';nextPair={colors:[randomColor(),randomColor()]};overlay.classList.add('hidden');lastTick=performance.now();spawn();draw();}
  function endGame(won){running=false;active=null;document.getElementById('status-label').textContent='FINISHED';titleEl.textContent=won?'TIME UP!':'GAME OVER';copyEl.innerHTML=`スコア <strong>${score.toLocaleString()}</strong><br>最大連鎖 <strong>${bestChain}</strong> 回`;startButton.textContent='もう一度プレイ';overlay.classList.remove('hidden');draw();}
  function update(now){requestAnimationFrame(update);if(!running)return;const dt=Math.min(100,now-lastTick);lastTick=now;seconds-=dt/1000;if(seconds<=0){seconds=0;timeEl.textContent='0';endGame(true);return;}const shown=Math.ceil(seconds);timeEl.textContent=shown;document.querySelector('.timer-card').classList.toggle('urgent',shown<=10);
    if(resolution){if(now>=resolution.until)settle();return;}
    if(!active)return;fallTimer+=dt;const speed=keys.down?55:fallMs;if(fallTimer>=speed){fallTimer=0;if(!move(0,1)){lockTimer+=dt;if(lockTimer>180)lock();}else lockTimer=0;}
  }
  const keys={down:false};
  document.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp',' '].includes(e.key))e.preventDefault();if(e.key==='ArrowLeft')move(-1,0);else if(e.key==='ArrowRight')move(1,0);else if(e.key==='ArrowUp'||e.key===' ')rotate();else if(e.key==='ArrowDown'){keys.down=true;move(0,1);}});
  document.addEventListener('keyup',e=>{if(e.key==='ArrowDown')keys.down=false;});
  let repeatTimer=null;document.querySelectorAll('[data-action]').forEach(button=>{const action=button.dataset.action;const perform=()=>{if(action==='left')move(-1,0);else if(action==='right')move(1,0);else if(action==='down')move(0,1);else rotate();};button.addEventListener('pointerdown',e=>{e.preventDefault();perform();if(action==='left'||action==='right'){repeatTimer=setInterval(perform,115);}if(action==='down')keys.down=true;});['pointerup','pointerleave','pointercancel'].forEach(ev=>button.addEventListener(ev,()=>{clearInterval(repeatTimer);repeatTimer=null;if(action==='down')keys.down=false;}));});
  startButton.addEventListener('click',start);document.getElementById('sound-button').addEventListener('click',e=>{soundOn=!soundOn;e.currentTarget.textContent=soundOn?'🔊':'🔇';});
  // Swipe left/right to shift and swipe up to rotate on the playfield.
  let touchStart=null;boardCanvas.addEventListener('pointerdown',e=>{touchStart={x:e.clientX,y:e.clientY};boardCanvas.setPointerCapture(e.pointerId);});boardCanvas.addEventListener('pointerup',e=>{if(!touchStart)return;const dx=e.clientX-touchStart.x,dy=e.clientY-touchStart.y;if(Math.abs(dx)>20||Math.abs(dy)>20){if(Math.abs(dx)>Math.abs(dy))move(dx>0?1:-1,0);else if(dy>0)move(0,1);else rotate();}touchStart=null;});
  window.addEventListener('resize',resize);resize();requestAnimationFrame(update);
})();
