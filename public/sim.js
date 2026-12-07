/* Interactive spatial index simulations, shown on concept cards that set "sim" in content/.
   Each operation (add a point, search) returns a list of scenes; the player just draws one scene at a time.
   A scene is { text, rects:[{x,y,w,h,c}], pts:[{x,y,c}], labels:[{x,y,t,c}], list?:[{t,c}] }. */
(function(){
"use strict";
var S = 320;           // the plane is S x S
var CAP = 4;           // quadtree and R-tree: most entries in one node
var MAXD = 5;          // quadtree: deepest split
var SEED_POINTS = [
  [38,42],[61,70],[75,55],[88,84],[69,96],[104,66],[52,118],[130,38],
  [214,48],[232,66],[251,58],[226,92],[268,104],[200,126],[290,40],
  [46,226],[92,262],[121,205],[150,170],[176,150],[168,232],
  [236,214],[254,236],[262,206],[281,252],[240,274],[300,300]
];

function pt(x,y){ return {x:x,y:y}; }
function box(x,y,w,h){ return {x:x,y:y,w:w,h:h}; }
function overlaps(a,b){ return a.x<=b.x+b.w && b.x<=a.x+a.w && a.y<=b.y+b.h && b.y<=a.y+a.h; }
function inside(p,b){ return p.x>=b.x && p.x<=b.x+b.w && p.y>=b.y && p.y<=b.y+b.h; }
function searchBox(q){ return box(q.x-q.r,q.y-q.r,q.r*2,q.r*2); }
function rect(b,c){ return {x:b.x,y:b.y,w:b.w,h:b.h,c:c}; }
function plural(n,w){ return n+" "+w+(n===1?"":"s"); }
// Point classes: "" untouched, "seen" compared and rejected, "hit" inside the search box, "new" just added.
function dots(points,marks){
  return points.map(function(p){ var m=marks&&marks.get(p); return {x:p.x,y:p.y,c:m||""}; });
}

/* ---------- Two separate 1D indexes ---------- */
function twoIndexes(){
  var points=[];
  function scene(text,rects,marks){ return {text:text,rects:rects||[],pts:dots(points,marks),labels:[]}; }
  return {
    add:function(p,quiet){
      points.push(p);
      if(quiet) return [];
      var m=new Map([[p,"new"]]);
      return [
        scene("The x index stores this point by its x value only.",[rect(box(p.x-1,0,2,S),"strip")],m),
        scene("The y index stores it by its y value only. Neither index knows which points are near each other in 2D.",[rect(box(0,p.y-1,S,2),"strip")],m)
      ];
    },
    search:function(q){
      var b=searchBox(q), col=box(b.x,0,b.w,S), row=box(0,b.y,S,b.h);
      var inX=points.filter(function(p){return inside(p,col);}), inY=points.filter(function(p){return inside(p,row);});
      var hits=inX.filter(function(p){return inside(p,row);});
      function marks(list){ var m=new Map(); list.forEach(function(p){ m.set(p,inside(p,b)?"hit":"seen"); }); return m; }
      return [
        scene("Search: every point inside the square.",[rect(b,"search")]),
        scene("The x index returns the whole vertical strip: "+plural(inX.length,"point")+".",[rect(col,"strip"),rect(b,"search")],marks(inX)),
        scene("The y index returns the whole horizontal strip: "+plural(inY.length,"point")+".",[rect(row,"strip"),rect(b,"search")],marks(inY)),
        scene("Intersect the two lists: "+(inX.length+inY.length)+" index entries read to find "+plural(hits.length,"result")+".",
          [rect(col,"strip"),rect(row,"strip"),rect(b,"search")],marks(inX.concat(inY)))
      ];
    },
    idle:function(){ return scene(plural(points.length,"point")+" indexed twice: once by x, once by y."); }
  };
}

/* ---------- Geohash (simplified: 4 cells per level, 3 levels) ---------- */
function geohash(){
  var LEVELS=3, N=1<<LEVELS, SIZE=S/N, points=[];
  function hashAt(x,y,levels){
    var cx=0,cy=0,size=S,code="";
    for(var i=0;i<levels;i++){
      size/=2;
      var right=x>=cx+size?1:0, down=y>=cy+size?1:0;
      code+=String(down*2+right); cx+=right*size; cy+=down*size;
    }
    return {code:code,cell:box(cx,cy,size,size)};
  }
  var cells=[];
  for(var r=0;r<N;r++) for(var c=0;c<N;c++) cells.push(hashAt(c*SIZE+1,r*SIZE+1,LEVELS));
  cells.sort(function(a,b){return a.code<b.code?-1:1;});

  function grid(){
    var g=cells.map(function(x){return rect(x.cell,"cell");});
    for(var i=0;i<4;i++) g.push(rect(box((i%2)*S/2,Math.floor(i/2)*S/2,S/2,S/2),"major"));
    return g;
  }
  function labels(hot){
    return cells.map(function(x){ return {x:x.cell.x+SIZE/2,y:x.cell.y+11,t:x.code,c:hot&&hot[x.code]?"hot":""}; });
  }
  // The B-tree view: points in code order.
  function sorted(marks){
    return points.map(function(p){return {p:p,code:hashAt(p.x,p.y,LEVELS).code};})
      .sort(function(a,b){return a.code<b.code?-1:a.code>b.code?1:0;})
      .map(function(e){return {t:e.code,c:(marks&&marks.get(e.p))||""};});
  }
  function scene(text,extra,marks,hot){
    return {text:text,rects:grid().concat(extra||[]),pts:dots(points,marks),labels:labels(hot),list:sorted(marks)};
  }
  return {
    add:function(p,quiet){
      if(quiet){ points.push(p); return []; }
      var m=new Map([[p,"new"]]), frames=[];
      points.push(p);
      for(var l=1;l<=LEVELS;l++){
        var h=hashAt(p.x,p.y,l);
        var s=scene("Level "+l+": the point is in cell "+h.code+".",[rect(h.cell,"current")],m);
        s.list=s.list.filter(function(e){return e.c!=="new";});
        frames.push(s);
      }
      var code=hashAt(p.x,p.y,LEVELS).code;
      frames.push(scene("Store the string \""+code+"\" in an ordinary B-tree index. It slots into sorted order.",[rect(hashAt(p.x,p.y,LEVELS).cell,"current")],m));
      return frames;
    },
    search:function(q){
      var b=searchBox(q);
      // Cells in code order, with touching codes merged into one range scan.
      var ranges=[];
      cells.forEach(function(x,i){
        var c=x.cell, touches=c.x<b.x+b.w && b.x<c.x+c.w && c.y<b.y+b.h && b.y<c.y+c.h;
        if(!touches) return;
        var last=ranges[ranges.length-1];
        if(last&&last.end===i-1){ last.end=i; last.cells.push(x); } else ranges.push({end:i,cells:[x]});
      });
      var marks=new Map(), done=[], hot={}, found=0;
      var frames=[scene("Search: find which cells the square touches.",[rect(b,"search")])];
      ranges.forEach(function(g,i){
        var codes=g.cells.map(function(x){return x.code;});
        codes.forEach(function(k){hot[k]=1;});
        g.cells.forEach(function(x){ done.push(rect(x.cell,"visited")); });
        var n=0;
        points.forEach(function(p){
          if(codes.indexOf(hashAt(p.x,p.y,LEVELS).code)<0) return;
          n++; var ok=inside(p,b); if(ok) found++; marks.set(p,ok?"hit":"seen");
        });
        var label=codes.length>1?codes[0]+" to "+codes[codes.length-1]:codes[0];
        frames.push(scene("Range scan "+(i+1)+" of "+ranges.length+": "+label+" reads "+plural(n,"point")+".",
          done.concat([rect(b,"search")]),new Map(marks),Object.assign({},hot)));
      });
      frames.push(scene(plural(found,"result")+" from "+plural(ranges.length,"range scan")+". Neighbouring cells can have codes far apart, so one square may need several scans.",
        done.concat([rect(b,"search")]),marks,hot));
      return frames;
    },
    idle:function(){ return scene("Each cell's code gets one digit longer per level: 0 top left, 1 top right, 2 bottom left, 3 bottom right."); }
  };
}

/* ---------- Quadtree ---------- */
function quadtree(){
  var points=[];
  function node(b,d){ return {box:b,depth:d,pts:[],kids:null}; }
  var root=node(box(0,0,S,S),0);
  function child(n,p){
    var mx=n.box.x+n.box.w/2, my=n.box.y+n.box.h/2;
    return n.kids[(p.y>=my?2:0)+(p.x>=mx?1:0)];
  }
  function split(n){
    var w=n.box.w/2, h=n.box.h/2;
    n.kids=[0,1,2,3].map(function(i){ return node(box(n.box.x+(i%2)*w,n.box.y+Math.floor(i/2)*h,w,h),n.depth+1); });
    n.pts.forEach(function(p){ child(n,p).pts.push(p); });
    n.pts=[];
  }
  function lines(n,out){ out=out||[]; out.push(rect(n.box,"node")); if(n.kids) n.kids.forEach(function(k){lines(k,out);}); return out; }
  function scene(text,extra,marks){ return {text:text,rects:lines(root).concat(extra||[]),pts:dots(points,marks),labels:[]}; }
  return {
    add:function(p,quiet){
      var frames=[], m=new Map([[p,"new"]]), n=root;
      points.push(p);
      function say(t){ if(!quiet) frames.push(scene(t,[rect(n.box,"current")],m)); }
      while(n.kids){ say("Level "+n.depth+": follow the quadrant that contains the point."); n=child(n,p); }
      n.pts.push(p);
      say("This quadrant now holds "+plural(n.pts.length,"point")+" (maximum "+CAP+").");
      // Split while over capacity; a tight cluster can force several splits in a row.
      var queue=[n];
      while(queue.length){
        var q=queue.shift();
        if(q.pts.length<=CAP||q.depth>=MAXD) continue;
        n=q; split(q);
        say("Over the maximum, so it splits into 4 and its points move down.");
        queue=queue.concat(q.kids);
      }
      return frames;
    },
    search:function(query){
      var b=searchBox(query), marks=new Map(), shade=[], skipped=0, visited=0, found=0;
      var frames=[scene("Search: the square is centred on your point, with the chosen distance each way.",[rect(b,"search")])];
      function snap(text,n){ frames.push(scene(text,shade.concat([rect(b,"search"),rect(n.box,"current")]),new Map(marks))); }
      (function visit(n){
        visited++;
        var where=n.depth?"Level "+n.depth+" quadrant":"Root";
        if(!overlaps(n.box,b)){ skipped++; snap(where+" does not touch the search square: skip it and everything inside.",n); return; }
        if(n.kids){ snap(where+" touches the square and has sub-quadrants: check each one.",n); n.kids.forEach(visit); return; }
        var hit=0;
        n.pts.forEach(function(p){ var ok=inside(p,b); if(ok){hit++;found++;} marks.set(p,ok?"hit":"seen"); });
        shade.push(rect(n.box,"visited"));
        snap(where+" touches the square: test its "+plural(n.pts.length,"point")+", "+hit+" inside.",n);
      })(root);
      frames.push(scene(plural(found,"result")+". Visited "+plural(visited,"quadrant")+", skipped "+skipped+", compared "+marks.size+" of "+plural(points.length,"point")+".",
        shade.concat([rect(b,"search")]),marks));
      return frames;
    },
    idle:function(){ return scene("A quadrant splits into 4 when it holds more than "+CAP+" points. Crowded areas get small quadrants."); }
  };
}

/* ---------- R-tree (simplified split: halve along the wider axis) ---------- */
function rtree(){
  var points=[];
  var root={leaf:true,items:[]};
  function boundsOf(item){ return item.items?item.box:box(item.x,item.y,0,0); }
  function union(a,b){
    var x=Math.min(a.x,b.x), y=Math.min(a.y,b.y);
    return box(x,y,Math.max(a.x+a.w,b.x+b.w)-x,Math.max(a.y+a.h,b.y+b.h)-y);
  }
  function refit(n){ n.box=n.items.map(boundsOf).reduce(union); }
  function area(b){ return (b.w+1)*(b.h+1); }
  function split(n){
    var cx=function(i){var b=boundsOf(i);return b.x+b.w/2;}, cy=function(i){var b=boundsOf(i);return b.y+b.h/2;};
    var spread=function(f){var v=n.items.map(f);return Math.max.apply(null,v)-Math.min.apply(null,v);};
    var f=spread(cx)>=spread(cy)?cx:cy;
    n.items.sort(function(a,b){return f(a)-f(b);});
    var other={leaf:n.leaf,items:n.items.splice(Math.ceil(n.items.length/2))};
    refit(n); refit(other); return other;
  }
  // Name boxes by position in the tree: A, B at the top, then A1, A2 inside A.
  function names(){
    var map=new Map();
    (function walk(n,prefix,depth){
      if(n.leaf) return;
      n.items.forEach(function(k,i){
        var name=depth===0?String.fromCharCode(65+i):depth===1?prefix+(i+1):prefix+String.fromCharCode(97+i);
        map.set(k,name); walk(k,name,depth+1);
      });
    })(root,"",0);
    return map;
  }
  // Snapshot of the tree for the player; state maps a node to "current", "open", "visited" or "skipped".
  function tree(state){
    var map=names();
    return (function copy(n){
      return {t:n===root?"root":map.get(n),c:(state&&state.get(n))||"",n:n.leaf?n.items.length:null,kids:n.leaf?[]:n.items.map(copy)};
    })(root);
  }
  // Outer boxes get their own class per level so nesting is visible.
  function lines(n,depth,out){
    if(!n.box) return out;
    if(n!==root) out.push(rect(pad(n.box,n.leaf?4:9),n.leaf?"leafbox":"midbox"));
    if(!n.leaf) n.items.forEach(function(k){lines(k,depth+1,out);});
    return out;
  }
  function pad(b,p){ return box(b.x-p,b.y-p,b.w+p*2,b.h+p*2); }
  function scene(text,extra,marks,state){
    var labels=[];
    names().forEach(function(name,n){ labels.push({x:n.box.x+(n.leaf?4:-2),y:n.box.y+(n.leaf?5:0),t:name,c:"name"}); });
    return {text:text,rects:lines(root,0,[]).concat(extra||[]),pts:dots(points,marks),labels:labels,tree:tree(state)};
  }
  return {
    add:function(p,quiet){
      var frames=[], m=new Map([[p,"new"]]);
      function say(t,n){ if(!quiet) frames.push(scene(t,n?[rect(pad(n.box,6),"current")]:[],m,n?new Map([[n,"current"]]):null)); }
      points.push(p);
      (function insert(n){
        if(n.leaf) n.items.push(p);
        else{
          var best=null,cost=Infinity,size=Infinity;
          n.items.forEach(function(k){
            var grow=area(union(k.box,boundsOf(p)))-area(k.box);
            if(grow<cost||(grow===cost&&area(k.box)<size)){ best=k; cost=grow; size=area(k.box); }
          });
          say("Choose the box that needs to grow the least to take the point.",best);
          var sibling=insert(best);
          if(sibling) n.items.splice(n.items.indexOf(best)+1,0,sibling);
        }
        refit(n);
        if(n.leaf) say("Add the point and stretch the box to fit ("+n.items.length+" of "+CAP+").",n);
        if(n.items.length<=CAP) return null;
        var other=split(n);
        if(n===root){
          root={leaf:false,items:[n,other]}; refit(root);
          say("The top node is over "+CAP+" entries: it splits, and a new level is added above.",root);
          return null;
        }
        say("Over "+CAP+" entries: the box splits in two, and the new box becomes an entry one level up.",n);
        return other;
      })(root);
      say("Done. Boxes at one level become the entries of the level above.");
      return frames;
    },
    search:function(query){
      var b=searchBox(query), marks=new Map(), shade=[], skipped=0, visited=0, found=0;
      var frames=[scene("Search depth-first, starting at the top level.",[rect(b,"search")])];
      var state=new Map();
      function snap(text,bx,n){
        var now=new Map(state); now.set(n,"current");
        frames.push(scene(text,shade.concat([rect(b,"search"),rect(bx,"current")]),new Map(marks),now));
      }
      (function visit(n,depth){
        if(n!==root){
          visited++;
          var bx=pad(n.box,n.leaf?4:9);
          if(!overlaps(n.box,b)){ skipped++; snap("Level "+depth+" box does not touch the square: skip all of it.",bx,n); state.set(n,"skipped"); return; }
          if(!n.leaf) snap("Level "+depth+" box touches the square: go down into it first.",bx,n);
        }
        state.set(n,n.leaf?"visited":"open");
        if(!n.leaf){ n.items.forEach(function(k){visit(k,depth+1);}); return; }
        var hit=0;
        n.items.forEach(function(p){ var ok=inside(p,b); if(ok){hit++;found++;} marks.set(p,ok?"hit":"seen"); });
        shade.push(rect(pad(n.box,4),"visited"));
        snap("Leaf box: test its "+plural(n.items.length,"point")+", "+hit+" inside. Then back up and try the next box.",pad(n.box,4),n);
      })(root,0);
      frames.push(scene(plural(found,"result")+". Checked "+plural(visited,"box").replace("boxs","boxes")+", skipped "+skipped+", compared "+marks.size+" of "+plural(points.length,"point")+".",
        shade.concat([rect(b,"search")]),marks,state));
      return frames;
    },
    idle:function(){ return scene("Each box holds at most "+CAP+" entries and is just big enough to contain them. Boxes may overlap."); }
  };
}

var KINDS={"two-indexes":twoIndexes,geohash:geohash,quadtree:quadtree,rtree:rtree};

/* ---------- Player ---------- */
var SVGNS="http://www.w3.org/2000/svg";
function svg(tag,attrs){
  var n=document.createElementNS(SVGNS,tag);
  Object.keys(attrs).forEach(function(k){n.setAttribute(k,attrs[k]);});
  return n;
}
function html(tag,cls,text){ var n=document.createElement(tag); if(cls)n.className=cls; if(text)n.textContent=text; return n; }

// Leaves are spaced evenly along the bottom; each parent sits above the middle of its children.
function drawTree(el,t){
  var GAP=34, ROW=46, next=0, depth=0, lines=[], nodes=[];
  (function place(n,d){
    depth=Math.max(depth,d);
    var kids=n.kids.map(function(k){return place(k,d+1);});
    var x=kids.length?(kids[0]+kids[kids.length-1])/2:GAP/2+GAP*next++;
    kids.forEach(function(k){ lines.push(svg("line",{x1:x,y1:d*ROW+22,x2:k,y2:(d+1)*ROW})); });
    nodes.push({x:x,y:d*ROW,n:n});
    return x;
  })(t,0);
  var width=Math.max(GAP*next,S), height=depth*ROW+38, shift=(width-GAP*next)/2;
  var g=svg("g",{transform:"translate("+shift+" 1)"});
  lines.forEach(function(l){g.appendChild(l);});
  nodes.forEach(function(e){
    g.appendChild(svg("rect",{x:e.x-15,y:e.y,width:30,height:22,rx:5,class:"tn "+e.n.c}));
    var name=svg("text",{x:e.x,y:e.y+15,class:"tt"}); name.textContent=e.n.t; g.appendChild(name);
    if(e.n.n!==null){ var c=svg("text",{x:e.x,y:e.y+34}); c.textContent=e.n.n+" pt"; g.appendChild(c); }
  });
  el.setAttribute("viewBox","0 0 "+width+" "+height);
  el.style.minWidth=Math.round(width*0.85)+"px";
  el.appendChild(g);
}

function build(kind){
  var model, frames, i, timer=null, mode="add", dist=45;
  var root=html("div","sim");
  var modes=html("div","row"), controls=html("div","row");
  function button(parent,text,fn){ var b=html("button","btn",text); b.type="button"; b.addEventListener("click",fn); parent.appendChild(b); return b; }
  var addBtn=button(modes,"Add point",function(){setMode("add");});
  var findBtn=button(modes,"Search",function(){setMode("search");});
  var distWrap=html("label","meta","Distance ");
  var slider=html("input"); slider.type="range"; slider.min="15"; slider.max="100"; slider.value=String(dist);
  slider.addEventListener("input",function(){dist=Number(slider.value);});
  distWrap.appendChild(slider); modes.appendChild(distWrap);
  var hint=html("p","meta");
  var canvas=svg("svg",{viewBox:"-10 -10 "+(S+20)+" "+(S+20),role:"img","aria-label":"Simulation plane. Click to add or search."});
  var status=html("p","sim-text"); status.setAttribute("aria-live","polite");
  var treeView=svg("svg",{class:"sim-tree",role:"img","aria-label":"The same boxes as a tree"});
  var treeWrap=html("div","scroll"); treeWrap.appendChild(treeView);   // a big tree scrolls instead of shrinking
  var list=html("div","sim-list");
  var back=button(controls,"Back",function(){stop();show(i-1);});
  var next=button(controls,"Next",function(){stop();show(i+1);});
  var play=button(controls,"Play",function(){ if(timer){stop();show(i);} else { if(i>=frames.length-1) show(0); start(); } });
  button(controls,"Random point",function(){ run(pt(12+Math.random()*(S-24),12+Math.random()*(S-24))); });
  button(controls,"Reset",reset);
  var count=html("span","meta"); controls.appendChild(count);
  [modes,hint,canvas,status,controls,treeWrap,list].forEach(function(n){root.appendChild(n);});

  function setMode(m){
    mode=m;
    addBtn.className="btn"+(m==="add"?" primary":""); addBtn.setAttribute("aria-pressed",String(m==="add"));
    findBtn.className="btn"+(m==="search"?" primary":""); findBtn.setAttribute("aria-pressed",String(m==="search"));
    distWrap.hidden=m!=="search";
    hint.textContent=m==="add"?"Tap the plane to add a point.":"Tap the plane to search around that spot.";
  }
  function draw(f){
    canvas.textContent="";
    canvas.appendChild(svg("rect",{x:0,y:0,width:S,height:S,class:"plane"}));
    f.rects.forEach(function(r){ canvas.appendChild(svg("rect",{x:r.x,y:r.y,width:r.w,height:r.h,class:r.c})); });
    f.labels.forEach(function(l){ var t=svg("text",{x:l.x,y:l.y,class:l.c}); t.textContent=l.t; canvas.appendChild(t); });
    f.pts.forEach(function(p){ canvas.appendChild(svg("circle",{cx:p.x,cy:p.y,r:p.c==="hit"||p.c==="new"?5.5:3.6,class:"pt "+p.c})); });
    status.textContent=f.text;
    treeView.textContent=""; treeWrap.hidden=!f.tree;
    if(f.tree) drawTree(treeView,f.tree);
    list.textContent="";
    if(f.list){
      list.appendChild(html("span","meta","B-tree, in key order:"));
      f.list.forEach(function(e){ list.appendChild(html("code",e.c,e.t)); });
    }
  }
  function show(n){
    i=Math.max(0,Math.min(n,frames.length-1));
    draw(frames[i]);
    back.disabled=i===0; next.disabled=i===frames.length-1;
    play.disabled=frames.length<2; play.textContent=timer?"Pause":"Play";
    count.textContent=frames.length>1?"Step "+(i+1)+" of "+frames.length:"";
  }
  function stop(){ if(timer){ clearInterval(timer); timer=null; } }
  function start(){
    stop();
    timer=setInterval(function(){ if(i>=frames.length-1){stop();show(i);} else show(i+1); },1100);
    show(i);
  }
  function run(p){
    stop();
    frames=mode==="add"?model.add(p):model.search({x:p.x,y:p.y,r:dist});
    i=0; start();
  }
  function reset(){
    stop();
    model=KINDS[kind]();
    SEED_POINTS.forEach(function(s){ model.add(pt(s[0],s[1]),true); });
    frames=[model.idle()]; show(0);
  }
  canvas.addEventListener("click",function(ev){
    var m=canvas.getScreenCTM(); if(!m)return;
    var p=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(m.inverse());
    run(pt(Math.max(1,Math.min(S-1,p.x)),Math.max(1,Math.min(S-1,p.y))));
  });
  setMode("add"); reset();
  return root;
}

// One instance per card, so points and progress survive the page re-rendering.
var made={};
window.Sim={ mount:function(id,kind){ return made[id]||(made[id]=build(kind)); }, kinds:Object.keys(KINDS) };
})();
