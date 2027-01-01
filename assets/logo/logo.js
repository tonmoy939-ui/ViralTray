/* Match the wordmark to the background actually behind it. */
(function () {
  "use strict";
  function parse(c) {
    var m = c && c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
    return {r:p[0],g:p[1],b:p[2],a:p.length > 3 ? p[3] : 1};
  }
  function update() {
    document.querySelectorAll(".vt-logo-word").forEach(function (el) {
      var node = el.parentElement;
      while (node) {
        var s = getComputedStyle(node);
        var c = parse(s.backgroundColor);
        if (c && c.a >= 0.8) {
          var l = (0.2126*c.r + 0.7152*c.g + 0.0722*c.b)/255;
          var tone = l > 0.55 ? "dark" : "light";
          if (el.getAttribute("data-logo-tone") !== tone) el.setAttribute("data-logo-tone",tone);
          return;
        }
        node = node.parentElement;
      }
    });
  }
  var queued=false;
  function schedule() {
    if(queued)return;
    queued=true;
    requestAnimationFrame(function(){queued=false;update();});
  }
  function start() {
    update();
    var obs=new MutationObserver(function(records){
      for(var i=0;i<records.length;i++){
        var rec=records[i];
        if(rec.type==="attributes"){
          if(rec.target===document.documentElement || rec.target===document.body){schedule();return;}
        } else {
          for(var j=0;j<rec.addedNodes.length;j++){
            var n=rec.addedNodes[j];
            if(n.nodeType===1 && (n.matches(".vt-logo-word") || n.querySelector(".vt-logo-word"))){schedule();return;}
          }
        }
      }
    });
    obs.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["class","data-theme","style","hidden"]});
    window.addEventListener("load",schedule);
    document.addEventListener("transitionend",schedule);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);
  else start();
})();
