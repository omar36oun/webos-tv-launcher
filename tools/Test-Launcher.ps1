# Test-Launcher.ps1 - scripted interaction tests of the launcher in headless Edge (LOCAL ONLY, no TV).
# Builds a test page that loads the real launcher files + a driver script, runs it on virtual time and prints PASS/FAIL per check.
$root = Split-Path $PSScriptRoot; $edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$dir = "$root\data\test"; New-Item -ItemType Directory -Force $dir | Out-Null
$base = [IO.File]::ReadAllText("$root\launcher\index.html", [Text.Encoding]::UTF8)
$base = $base.Replace('href="style.css"', 'href="../../launcher/style.css"').Replace('src="i18n.js"', 'src="../../launcher/i18n.js"').Replace('src="local.js"', 'src="../../launcher/local.js"').Replace('src="bg/meta.js"', 'src="../../launcher/bg/meta.js"').Replace('src="icons/apps.js"', 'src="../../launcher/icons/apps.js"').Replace('src="app.js"></script>', 'src="../../launcher/app.js"></script>@@DRIVER@@')

function Run-Case($name, $pre, $driver, $budget = 20000) {
  $html = $base.Replace('<script src="../../launcher/i18n.js"></script>', "<script>$pre</script><script src=""../../launcher/i18n.js""></script>").Replace('@@DRIVER@@', "<pre id=""result""></pre><script>$driver</script>")
  $f = "$dir\t_$name.html"; [IO.File]::WriteAllText($f, $html, (New-Object Text.UTF8Encoding $false))
  $dom = & $edge --headless=new --disable-gpu --window-size=1920,1080 --virtual-time-budget=$budget --dump-dom "file:///$($f.Replace('\','/'))" 2>$null | Out-String
  $m = [regex]::Match($dom, '<pre id="result">(.*?)</pre>', 'Singleline'); if (-not $m.Success -or -not $m.Groups[1].Value.Trim()) { "[$name] NO RESULT (driver error?)"; return }
  [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value).Trim()
}
$helpers = @'
var R=[]; function ok(n,c){R.push((c?'PASS ':'FAIL ')+n)} function $(i){return document.getElementById(i)}
function key(t,k){document.dispatchEvent(new KeyboardEvent(t,{keyCode:k,bubbles:true,cancelable:true}))}
function titles(){return [].map.call(document.querySelectorAll('#row .name'),function(n){return n.textContent})}
function done(){document.getElementById('result').textContent=R.join('\n')}
function toastShown(){return !$('toast').hidden}
'@

# ---- Case 1: default order, short press launches, long press opens menu and does NOT launch
$c1 = $helpers + @'
setTimeout(function(){
  var want=['Video','Clips','News','Films','Player','Guide','Web Browser','Media Player','Developer Mode','LG Content Store','Music'];
  var t=titles(); ok('default order = requested 11 apps, hidden ones absent', JSON.stringify(t)===JSON.stringify(want));
  ok('English / LTR by default', document.documentElement.lang==='en' && document.documentElement.dir==='ltr');
  // short press
  key('keydown',13); setTimeout(function(){ key('keyup',13);
    ok('short press launches the focused app (launch attempted => toast)', toastShown());
    $('toast').hidden=true;
    // long press
    key('keydown',13);
    setTimeout(function(){ ok('long press opens the context menu', !$('menu').hidden);
      ok('menu has the 5 required actions', $('mList').children.length===5 && /Move app/.test($('mList').textContent) && /favorites/.test($('mList').textContent) && /Hide from Home/.test($('mList').textContent) && /App information/.test($('mList').textContent) && /Cancel/.test($('mList').textContent));
      key('keydown',13); key('keydown',13); // auto-repeat while still held must NOT activate an item
      ok('held OK does not trigger a menu item', !$('menu').hidden);
      key('keyup',13);
      ok('releasing a long press does NOT launch the app', !toastShown());
      key('keydown',461); key('keyup',461);
      ok('Back closes the menu', $('menu').hidden);
      done();
    }, 800);
  }, 120);
}, 200);
'@
"=== Case 1: default order / short vs long press"; Run-Case 'c1' '' $c1

# ---- Case 2: move mode (keyboard), save, persistence format; cancel restores
$c2 = $helpers + @'
function longPress(cb){ key('keydown',13); setTimeout(function(){ key('keyup',13); setTimeout(cb,420); },800); }
function pick(cb){ setTimeout(function(){ key('keydown',13); setTimeout(function(){ key('keyup',13); cb(); },60); },420); }   // menu item: OK press
setTimeout(function(){
  var before=titles();
  longPress(function(){                       // menu open on tile 0 (first app)
    pick(function(){                          // "Move app" is item 0
      ok('move mode shows hint + moving tile', !$('moveHint').hidden && !!document.querySelector('.tile.moving'));
      key('keydown',39); key('keydown',39);   // move right twice
      var t=titles(); ok('arrow keys move the app (2 places right)', t[2]==='Video' && t[0]==='Clips');
      key('keydown',461);                     // Back = cancel
      ok('Back cancels and restores the old order', JSON.stringify(titles())===JSON.stringify(before) && $('moveHint').hidden);
      longPress(function(){ pick(function(){
        key('keydown',39);                    // move once
        key('keydown',13); key('keyup',13);   // OK = save
        ok('OK saves the new order', titles()[1]==='Video' && $('moveHint').hidden);
        var saved=JSON.parse(localStorage.getItem('cleanlg.cfg.v2'));
        ok('saved order is persisted with customOrder=true', saved.customOrder===true && saved.apps[1].id==='sample.video');
        done();
      }); });
    });
  });
}, 200);
'@
"=== Case 2: move / cancel / save"; Run-Case 'c2' 'localStorage.clear();' $c2

# ---- Case 3: favorites, hide, restore via Manage apps, reset order
$c3 = $helpers + @'
function longPress(cb){ key('keydown',13); setTimeout(function(){ key('keyup',13); setTimeout(cb,420); },800); }
function ok1(cb){ setTimeout(function(){ key('keydown',13); setTimeout(function(){ key('keyup',13); cb(); },60); },420); }
function down(n){ for(var i=0;i<n;i++) key('keydown',40); }
setTimeout(function(){
  longPress(function(){                      // tile 0 = first app
    down(1); ok1(function(){                 // favorites
      ok('favorite adds a star badge', !!document.querySelector('.tile .star'));
      longPress(function(){ down(2); ok1(function(){     // Hide from Home
        ok('hide removes the app from the row', titles().indexOf('Video')<0 && titles().length===10);
        // open Manage apps via the header Tools button: grid -> up to the header (Tools is focused by default), OK, then item 1
        key('keydown',38); key('keydown',13); key('keyup',13);
        setTimeout(function(){
          down(2); ok1(function(){
          ok('Manage apps opens', !$('menu').hidden && /Manage apps/.test($('mTitle').textContent));
          ok1(function(){                    // Hidden apps (item 0)
            ok('hidden list shows the hidden app with Restore', /Video/.test($('mList').textContent) && /Restore/.test($('mList').textContent));
            ok1(function(){                  // restore first entry
              ok('restore brings the app back', titles().indexOf('Video')>=0);
              key('keydown',461);            // back to Manage
              down(1); ok1(function(){       // Reset order (item 1)
                ok('reset order restores the preferred default order', titles()[0]==='Video' && JSON.parse(localStorage.getItem('cleanlg.cfg.v2')).customOrder===false);
                done();
              });
            });
          });
          });
        }, 500);
      }); });
    });
  });
}, 200);
'@
"=== Case 3: favorite / hide / restore / reset"; Run-Case 'c3' 'localStorage.clear();' $c3

# ---- Case 4: persistence across restarts/updates: custom order kept; a NEW app is appended, not reordered
$seed = @'
localStorage.clear();
localStorage.setItem('cleanlg.cfg.v2', JSON.stringify({lang:'en',profile:'ultra',customOrder:true,apps:[
 {id:'sample.films',hidden:false,fav:true},{id:'sample.video',hidden:false},{id:'com.palmdts.devmode',hidden:true},
 {id:'sample.clips',hidden:false},{id:'sample.news',hidden:false},{id:'sample.player',hidden:false}]}));
'@
$c4 = $helpers + @'
setTimeout(function(){
  var t=titles();
  ok('saved custom order is kept after a restart/update (Films, first app, Clips order)', t[0]==='Films' && t[1]==='Video' && t[2]==='Clips');
  ok('saved hidden state is kept (Developer Mode hidden)', t.indexOf('Developer Mode')<0);
  ok('saved favorite is kept', document.querySelectorAll('.tile .star').length===1);
  ok('apps missing from the saved list (new/updated) are appended AFTER the saved ones', t.indexOf('Music')>t.indexOf('Player') && t[t.length-1]==='Music');
  done();
}, 200);
'@
"=== Case 4: persistence + new-app append"; Run-Case 'c4' $seed $c4

# ---- Case 5: pointer long press opens menu without launching; pointer click launches
$c5 = $helpers + @'
function ev(t,el){ el.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true})); }
setTimeout(function(){
  var tile=document.querySelector('#row .tile');
  ev('mousedown',tile);
  setTimeout(function(){
    ok('pointer long press opens the context menu', !$('menu').hidden);
    ev('mouseup',tile); ev('click',tile);
    ok('the click that ends a long press does NOT launch', !toastShown() && !$('menu').hidden);
    key('keydown',461); key('keyup',461);
    setTimeout(function(){ ev('mousedown',tile); ev('mouseup',tile); ev('click',tile);
    ok('a normal pointer click launches', toastShown());
    done(); },700);
  }, 800);
}, 200);
'@
"=== Case 5: pointer"; Run-Case 'c5' 'localStorage.clear();' $c5

# ---- Case 6: grid navigation, Back handling, no overlay/debug, tools menu + background selector
$c6 = $helpers + @'
function foc(){ var t=document.querySelectorAll('.tile'); for(var i=0;i<t.length;i++) if(t[i].classList.contains('f')) return i; return -1; }
setTimeout(function(){
  ok('grid has 6 columns', getComputedStyle($('row')).gridTemplateColumns.split(' ').length===6);
  ok('focus starts on the first app', foc()===0);
  key('keydown',40); ok('Down moves one row (index 6)', foc()===6);
  key('keydown',39); ok('Right moves within the row', foc()===7);
  key('keydown',38); ok('Up moves back one row', foc()===1);
  key('keydown',38); ok('Up from the top row goes to the header buttons', !!document.querySelector('#tools .f') && foc()===-1);
  key('keydown',40); ok('Down returns to the grid', foc()===1);
  var e=new KeyboardEvent('keydown',{keyCode:461,bubbles:true,cancelable:true}); document.dispatchEvent(e);
  ok('Back at the root is consumed (no system exit prompt)', e.defaultPrevented===true);
  var e2=new KeyboardEvent('keyup',{keyCode:461,bubbles:true,cancelable:true}); document.dispatchEvent(e2);
  ok('Back key-up is consumed too', e2.defaultPrevented===true);
  ok('no ambient overlay element exists', !$('ambient'));
  ok('no debug text in the page', !/frames=|dropped=|canPlay/.test(document.body.innerText));
  document.dispatchEvent(new Event('webOSRelaunch'));
  ok('Home/relaunch lands on the plain grid', foc()===0 && $('menu').hidden && $('clean').hidden);
  key('keydown',38);   // header (Tools focused by default)
  key('keydown',13); setTimeout(function(){ key('keyup',13);
    ok('tools menu opens with Background, Brightness, Screensaver and Network diagnostics', !$('menu').hidden && /Background/.test($('mList').textContent) && /Brightness/.test($('mList').textContent) && /screensaver/i.test($('mList').textContent) && /Network diagnostics/.test($('mList').textContent));
    key('keydown',40); key('keydown',40); key('keydown',40);   // Background (index 3)
    setTimeout(function(){ var m0=window.CleanLG.cfg.bgMode; key('keydown',13); key('keyup',13);
      ok('Background selector cycles (leaves the photo)', window.CleanLG.cfg.bgMode!==m0);
      done(); },450);
  },400);
}, 300);
'@
"=== Case 6: grid / Back / tools / background"; Run-Case 'c6' 'localStorage.clear();' $c6

# ---- Case 8: Network Diagnostics opens on demand only, starts nothing by itself, Back closes it
$c8 = $helpers + @'
setTimeout(function(){
  var reqs=0; var of=window.fetch; window.fetch=function(){ if(/cloudflare/.test(String(arguments[0]))) reqs++; return of.apply(this,arguments); };
  ok('no network requests to the test host at start-up', reqs===0);
  key('keydown',38); key('keydown',13); setTimeout(function(){ key('keyup',13);
    key('keydown',40); setTimeout(function(){ key('keydown',13); key('keyup',13);
      ok('Network diagnostics panel opens', !$('net').hidden && /Network diagnostics/.test($('nTitle').textContent));
      ok('opening it starts no test by itself', reqs===0 && $('nStats').textContent==='');
      ok('three buttons: quick, speed, close', document.querySelectorAll('[data-net]').length===3);
      key('keydown',461); key('keyup',461);
      ok('Back closes it and returns to the header', $('net').hidden && !!document.querySelector('#tools .f'));
      ok('still no requests afterwards', reqs===0);
      done(); },450);
  },400);
}, 300);
'@
"=== Case 8: network diagnostics"; Run-Case 'c8' 'localStorage.clear();' $c8

# ---- Case 9: test hooks cannot reach production: launch parameters start nothing and change nothing
$c9 = $helpers + @'
setTimeout(function(){
  ok('launch parameters cannot start the screensaver', window.CleanLG.saver.on()===false && $('ss').hidden);
  ok('launch parameters cannot change the wallpaper or brightness', window.CleanLG.cfg.bgMode!=='dark' && window.CleanLG.cfg.bright===3);
  done();
}, 4000);
'@
"=== Case 9: no launch-parameter test hooks"; Run-Case 'c9' 'localStorage.clear(); window.PalmSystem = { launchParams: JSON.stringify({ saver: true, bgMode: "dark", bright: 5, ambient: true, profile: "ambient" }) };' $c9

# ---- Case 10: weather is off unless launcher/local.js sets a location
$c10 = $helpers + @'
setTimeout(function(){
  ok('weather widget is hidden without a configured location', $('weather').hidden===true);
  ok('no weather request or cache without a configured location', localStorage.getItem('cleanlg.cache.weather')===null);
  done();
}, 500);
'@
"=== Case 10: weather off by default"; Run-Case 'c10' 'localStorage.clear();' $c10

# ---- Case 11: the three interface languages set direction and strings
foreach ($case in @(@{l='en';d='ltr'}, @{l='ar';d='rtl'}, @{l='he';d='rtl'})) {
  $c11 = $helpers + @'
setTimeout(function(){
  var h=document.documentElement;
  ok('LANG: page language and direction applied', h.lang==='LANG' && h.dir==='DIR');
  ok('LANG: tools button label comes from the LANG strings', $('tTools').getAttribute('aria-label')===I18N.LANG.tools);
  ok('LANG: screensaver strings exist', !!I18N.LANG.ss_title && !!I18N.LANG.ss_preview);
  var before=document.querySelector('.tile.f'); key('keydown', 'DIR'==='rtl' ? 37 : 39);
  ok('LANG: the arrow pointing along the reading direction moves to the next app', document.querySelectorAll('.tile')[1].classList.contains('f') && !before.classList.contains('f'));
  key('keydown',38); key('keydown',13); setTimeout(function(){ key('keyup',13);   // header -> Tools menu
    setTimeout(function(){ key('keydown',13); key('keyup',13);                    // first entry: Smart Clean
      var b=document.querySelectorAll('[data-clean]'), along='DIR'==='rtl' ? 37 : 39, against='DIR'==='rtl' ? 39 : 37;
      ok('LANG: Smart Clean opens on its first button', !$('clean').hidden && b[0].classList.contains('f'));
      key('keydown',against); ok('LANG: the arrow against the reading direction stays on the first panel button', b[0].classList.contains('f'));
      key('keydown',along); ok('LANG: the arrow along the reading direction moves to the next panel button', b[1].classList.contains('f') && !b[0].classList.contains('f'));
      done(); },450);
  },400);
}, 300);
'@
  $c11 = $c11.Replace('LANG', $case.l).Replace('DIR', $case.d)
  "=== Case 11: language $($case.l)"; Run-Case "c11$($case.l)" "localStorage.clear(); localStorage.setItem('cleanlg.cfg.v2', JSON.stringify({lang:'$($case.l)'}));" $c11
}

# ---- Case 12: screensaver timeout setting, activation and wake
$c12 = $helpers + @'
setTimeout(function(){
  var c=window.CleanLG.cfg, sv=window.CleanLG.saver;
  ok('screensaver timeout defaults to 10 minutes', c.ssMin===10 && !sv.on());
  key('keydown',38); key('keydown',13); setTimeout(function(){ key('keyup',13);
    for(var i=0;i<5;i++) key('keydown',40);           // Screensaver is item 5
    setTimeout(function(){ key('keydown',13); key('keyup',13);
      ok('the timeout setting cycles 10 -> 15 minutes and is saved', c.ssMin===15 && JSON.parse(localStorage.getItem('cleanlg.cfg.v2')).ssMin===15);
      key('keydown',461); key('keyup',461);
      setTimeout(function(){
        ok('not started before the timeout', !sv.on());
        setTimeout(function(){
          ok('starts after the chosen timeout', sv.on() && !$('ss').hidden && !!$('ssDate').textContent);
          $('toast').hidden=true; key('keydown',13); key('keyup',13);
          ok('a key press only wakes it and launches nothing', !sv.on() && $('ss').hidden && !toastShown());
          done();
        }, 2*60000);
      }, 14*60000);
    }, 450);
  }, 400);
}, 300);
'@
"=== Case 12: screensaver timeout"; Run-Case 'c12' 'localStorage.clear();' $c12 2000000

# ---- Case 13: animated background is offered, selectable and saved
$c13 = $helpers + @'
setTimeout(function(){
  var c=window.CleanLG.cfg;
  ok('animated background is packaged; the photo stays the default', BG_LIVE===true && c.bgMode==='photo');
  key('keydown',38); key('keydown',13); setTimeout(function(){ key('keyup',13);
    for(var i=0;i<3;i++) key('keydown',40);
    setTimeout(function(){ key('keydown',13); key('keyup',13);
      ok('selector switches to the animated background and saves it', c.bgMode==='live' && JSON.parse(localStorage.getItem('cleanlg.cfg.v2')).bgMode==='live');
      done(); },450);
  },400);
}, 300);
'@
"=== Case 13: animated background"; Run-Case 'c13' 'localStorage.clear();' $c13

