// Name suggestions, route planner map and manager benchmark. Loaded after app.js, which provides api, note, chips, S, $, $$, esc and show.

// Name Suggestions
(()=>{
  const q=$('#q'),ul=$('#sug');let seq=0,timer=null,items=[],cur=-1;
  const close=()=>{ul.hidden=true;items=[];cur=-1;q.setAttribute('aria-expanded','false');q.removeAttribute('aria-activedescendant')};
  const paint=()=>{
    ul.innerHTML=items.map((s,i)=>`<li role="option" id="sug${i}" data-i="${i}" aria-selected="${i===cur}">${esc(s)}</li>`).join('');
    ul.hidden=!items.length;q.setAttribute('aria-expanded',String(!!items.length));
    if(cur>=0)q.setAttribute('aria-activedescendant','sug'+cur);else q.removeAttribute('aria-activedescendant');
  };
  const pick=s=>{q.value=s;close();$('#f-find button').click()};
  q.addEventListener('input',()=>{
    clearTimeout(timer);
    const v=q.value.trim();
    if($('input[name=mode]:checked').value!=='name'||!v||!S.token)return close();
    timer=setTimeout(async()=>{
      const my=++seq,j=await api('GET','/api/suggest?q='+encodeURIComponent(v));
      if(my!==seq)return;
      if(!j.ok)return close();
      items=j.data.suggestions;cur=-1;paint();
    },180);
  });
  q.addEventListener('keydown',e=>{
    if(ul.hidden)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();cur=(cur+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;paint()}
    else if(e.key==='Enter'&&cur>=0){e.preventDefault();pick(items[cur])}
    else if(e.key==='Escape')close();
  });
  ul.addEventListener('mousedown',e=>{const li=e.target.closest('li');if(li){e.preventDefault();pick(items[+li.dataset.i])}});
  q.addEventListener('blur',()=>setTimeout(close,120));
  $('#f-find').addEventListener('submit',close);
  $$('input[name=mode]').forEach(r=>r.addEventListener('change',close));
})();

// Manager Benchmark
if($('#p-bench'))(()=>{
  const lg=(v,max)=>Math.max(2,Math.round(100*Math.log10(1+v)/Math.log10(1+max)));
  const us=v=>v>=1000?(v/1000).toFixed(2)+' ms':v+' µs';
  const meter=(v,max)=>`<span class="meter"><i style="width:${lg(v,max)}%"></i></span>`;
  $('#run-bench').onclick=async e=>{
    const b=e.currentTarget;b.disabled=true;$('#r-bench').innerHTML='';note($('#m-bench'),'Running on the real database. This can take a few seconds…');
    const j=await api('POST','/api/benchmark');b.disabled=false;
    if(!j.ok)return note($('#m-bench'),j.error.message,'bad');
    const D=j.data,maxS=Math.max(...D.sorts.map(s=>s.ms||0)),maxQ=Math.max(...D.searches.map(s=>s.total_ms));
    chips($('#m-bench'),[['items tested',D.n],['to read every ID from DynamoDB',D.read_ms+' ms'],['search targets',D.targets],['round trip',j.ms+' ms']].concat(D.demo?[['values are samples','Demo mode']]:[]));
    $('#r-bench').innerHTML=
      '<h3>Sorting the item IDs</h3><div class="scroll"><table><thead><tr><th>Algorithm</th><th>Time</th><th>Compared (log scale)</th><th>Complexity</th></tr></thead><tbody>'+
      D.sorts.map(s=>`<tr><td class="nm">${esc(s.name)}</td><td class="num">${s.ms==null?'skipped':s.ms+' ms'}</td><td>${s.ms==null?esc(s.note):meter(s.ms,maxS)}</td><td class="cx">${esc(s.complexity)}</td></tr>`).join('')+
      '</tbody></table></div><h3>Finding one item by ID</h3><div class="scroll"><table><thead><tr><th>Method</th><th>Prepare</th><th>Per lookup</th><th>Total for one lookup</th><th>Compared (log scale)</th><th>Complexity</th></tr></thead><tbody>'+
      D.searches.map(s=>`<tr><td class="nm">${esc(s.name)}</td><td class="num">${s.prep_ms} ms</td><td class="num">${us(s.per_lookup_us)}</td><td class="num">${s.total_ms} ms</td><td>${meter(s.total_ms,maxQ)}</td><td class="cx">${esc(s.complexity)}</td></tr>`).join('')+
      '</tbody></table></div><p class="hint">Sorting is repeated on every request in the backend, so preparation counts toward one lookup. Results include network time only for the DynamoDB lookup.</p>';
  };
})();

// Route Planner (Held-Karp)
if($('#p-route'))(()=>{
  let map=null,marks=[],line=null,busy=false;
  const cache=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const pin=(txt,w)=>L.divIcon({className:'',html:`<span class="pin${w?' w':''}">${txt}</span>`,iconSize:[30,30],iconAnchor:[15,15]});
  function init(){
    if(map)return setTimeout(()=>map.invalidateSize(),50);
    map=L.map('map').setView([21.0285,105.8542],11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
    setTimeout(()=>map.invalidateSize(),50);
  }
  const _show=show;show=function(t){_show(t);if(t==='route')init()};
  const clearMap=()=>{marks.forEach(m=>m.remove());marks=[];if(line){line.remove();line=null}};

  // Address to coordinates with OpenStreetMap Nominatim (limit: 1 request per second). Demo mode fakes it.
  async function geocode(text){
    const key=text.trim().toLowerCase();
    if(cache.has(key))return cache.get(key);
    let r=null;
    if(demo){let h=0;for(const ch of key)h=(h*31+ch.charCodeAt(0))>>>0;r={lat:21.0285+((h%1000)-500)/9000,lng:105.8542+(((h>>>10)%1000)-500)/9000,name:text.trim()}}
    else{
      const res=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=vn&accept-language=en&q='+encodeURIComponent(text));
      const j=await res.json();if(j[0])r={lat:+j[0].lat,lng:+j[0].lon,name:j[0].display_name};
      await sleep(1100);
    }
    if(r)cache.set(key,r);
    return r;
  }
  async function roadMatrix(P){
    try{
      const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);
      const r=await fetch('https://router.project-osrm.org/table/v1/driving/'+P.map(p=>p.lng+','+p.lat).join(';')+'?annotations=distance',{signal:c.signal});
      clearTimeout(t);const d=await r.json();
      if(d.code==='Ok'&&d.distances.every(row=>row.every(x=>x!==null)))return d.distances;
    }catch(e){}
    return null;
  }
  async function drawRoute(order,trip,pts,src){
    const seq=order.concat(trip?[0]:[]).map(i=>pts[i]);let ll=seq.map(p=>[p.lat,p.lng]),dashed=true;
    if(src==='road')try{
      const r=await fetch('https://router.project-osrm.org/route/v1/driving/'+seq.map(p=>p.lng+','+p.lat).join(';')+'?overview=full&geometries=geojson');
      const d=await r.json();if(d.code==='Ok'){ll=d.routes[0].geometry.coordinates.map(c=>[c[1],c[0]]);dashed=false}
    }catch(e){}
    line=L.polyline(ll,{color:'#2457d6',weight:5,opacity:.85,dashArray:dashed?'8 8':null}).addTo(map);
    map.fitBounds(line.getBounds(),{padding:[40,40]});
  }
  $('#run-route').onclick=async e=>{
    if(busy)return;
    const w=$('#addr-w').value.trim(),cl=$('#addr-c').value.split('\n').map(s=>s.trim()).filter(Boolean);
    if(!w)return note($('#m-route'),'Type the warehouse address.','bad');
    if(!cl.length)return note($('#m-route'),'Type at least one client address.','bad');
    if(cl.length>12)return note($('#m-route'),'At most 12 client addresses.','bad');
    const b=e.currentTarget,labels=[w,...cl],pts=[];
    busy=true;b.disabled=true;$('#r-route').innerHTML='';clearMap();init();
    try{
      for(let i=0;i<labels.length;i++){
        note($('#m-route'),`Looking up address ${i+1} of ${labels.length}…`);
        const g=await geocode(labels[i]);
        if(!g)throw new Error(`Address not found: ${labels[i]}. Add the street, district and city.`);
        pts.push({lat:+g.lat.toFixed(6),lng:+g.lng.toFixed(6),name:g.name});
      }
      note($('#m-route'),'Getting road distances and solving the route…');
      const trip=$('#trip').checked,matrix=await roadMatrix(pts);
      const j=await api('POST','/api/route',{algorithm:'held_karp',points:pts.map(({lat,lng})=>({lat,lng})),round_trip:trip,matrix});
      if(!j.ok)throw new Error(j.error.message);
      const D=j.data,visit=[];D.order.forEach((p,k)=>visit[p]=k);
      pts.forEach((p,i)=>marks.push(L.marker([p.lat,p.lng],{icon:pin(i===0?'W':visit[i],i===0),keyboard:false}).bindTooltip(labels[i]).addTo(map)));
      await drawRoute(D.order,trip,pts,D.distance_source);
      chips($('#m-route'),[['algorithm','Held-Karp'],['shortest distance',(D.distance_m/1000).toFixed(2)+' km'],['subproblems solved',D.checked.toLocaleString()],
        ['solved in',D.elapsed_ms+' ms'],['distances',D.distance_source==='road'?'by road':'straight line']]);
      $('#r-route').innerHTML='<h3>Visit order</h3><ol class="order"><li><span class="pin w">W</span><div><b>Warehouse</b><br>'+esc(labels[0])+'</div></li>'+
        D.order.slice(1).map((p,k)=>`<li><span class="pin">${k+1}</span><div><b>${esc(labels[p])}</b><br><span class="cx">${esc(pts[p].name)}</span></div></li>`).join('')+
        (trip?'<li><span class="pin w">W</span><div>Back to the warehouse</div></li>':'')+'</ol>';
    }catch(err){note($('#m-route'),err.message||'Address lookup is unavailable. Try again.','bad')}
    finally{busy=false;b.disabled=false}
  };
  $('#clear-stops').onclick=()=>{$('#addr-w').value=$('#addr-c').value='';clearMap();$('#r-route').innerHTML='';note($('#m-route'))};
})();

// Route Planner Benchmark 
if($('#p-rbench'))(()=>{
  $('#run-rbench').onclick=async e=>{
    const b=e.currentTarget;b.disabled=true;$('#r-rbench').innerHTML='';
    note($('#m-rbench'),'Running all three algorithms on random stops. This can take around ten seconds…');
    const j=await api('POST','/api/route-benchmark');b.disabled=false;
    if(!j.ok)return note($('#m-rbench'),j.error.message,'bad');
    const S=j.data.sizes,by=(row,a)=>row.results.find(r=>r.algorithm===a);
    chips($('#m-rbench'),[['stop counts tested',S.length],['round trip',j.ms+' ms']].concat(j.data.demo?[['values are samples','Demo mode']]:[]));
    const cell=(r,unit)=>r.skipped?'<td class="cx">skipped, too slow</td>':`<td class="num">${r.elapsed_ms} ms<span class="sub2">${r.checked.toLocaleString()} ${unit}</span></td>`;
    $('#r-rbench').innerHTML='<div class="scroll"><table><thead><tr><th>Client stops</th><th>Brute force</th><th>Held-Karp</th><th>Nearest neighbour</th><th>Shortest route</th><th>Greedy is longer by</th></tr></thead><tbody>'+
      S.map(row=>{const bf=by(row,'brute_force'),hk=by(row,'held_karp'),nn=by(row,'nearest_neighbour');
        const agree=!bf.skipped&&Math.abs(bf.distance_m-hk.distance_m)<1?'<span class="sub2">brute force agrees</span>':'';
        return `<tr><td class="num">${row.stops}</td>${cell(bf,'routes')}${cell(hk,'subproblems')}${cell(nn,'comparisons')}<td class="num">${(hk.distance_m/1000).toFixed(2)} km${agree}</td><td class="num">${nn.gap_pct}%</td></tr>`}).join('')+
      '</tbody></table></div><p class="hint">Brute force tries every order, so its time multiplies with each extra stop and it stops at 9. Held-Karp reuses partial answers and still finds the shortest route. Nearest neighbour is fastest but can be longer.</p>';
  };
})();