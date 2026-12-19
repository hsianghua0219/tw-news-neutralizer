(()=>{const{VIEW_LABELS:At,WEEKDAY_LABELS:St,state:i,els:m,isCategoryEnabled:Ct,saveStoredPrefs:Tt,escapeHtml:o,formatParagraphsHtml:L,isSafeHttpUrl:_,getCategory:Q,getSoftToneClass:B,getTags:q,getContentType:N,buildShortLead:X,formatTime:A,formatFullEditionDate:F,getTaipeiTodayYYMMDD:U,getResetAnchorInfo:Mt,normalizeSources:D,normalizeStructuredPerspectives:tt,parseTopicPerspectives:Et,getDigestLink:et,getRelatedNewsLinks:Lt,findGeneratedEdition:It,getFilteredArticles:nt,getLongTermTopics:st,getTimelineNodes:it,getFilteredEmergencyAlerts:rt,getIntroFocusItems:ot,normalizeSafeArticleFile:at}=window.TonerApp,lt=1024,ct=["RSS / Bing \u6AA2\u7D22","\u7BE9\u9078\u53BB\u91CD","AI \u6574\u7406","Cloud Firestore \u8CC7\u6599\u5EAB","GitHub \u6B78\u6A94","\u524D\u7AEF\u95B1\u8B80\u5668"],Ht=[{name:"\u4E2D\u592E\u901A\u8A0A\u793E\uFF08CNA\uFF09",tag:"\u7D9C\u5408\u901A\u8A0A\u793E",url:"https://www.cna.com.tw/about/rss.aspx"},{name:"\u516C\u8996\u65B0\u805E\u7DB2\uFF08PTS\uFF09",tag:"\u516C\u5171\u5A92\u9AD4",url:"https://news.pts.org.tw/xml/newsfeed.xml"},{name:"\u74B0\u5883\u8CC7\u8A0A\u4E2D\u5FC3\uFF08E-info\uFF09",tag:"\u74B0\u5883\u751F\u614B",url:"https://e-info.org.tw/rss/eic.xml"},{name:"\u4E0A\u4E0B\u6E38\uFF08News&Market\uFF09",tag:"\u8FB2\u696D\u98DF\u5B89",url:"https://www.newsmarket.com.tw/feed/"},{name:"\u4E2D\u592E\u5EE3\u64AD\u96FB\u81FA\uFF08Rti\uFF09",tag:"\u516C\u5171\u5EE3\u64AD",url:"https://www.rti.org.tw/rss/"}],_t=[{name:"Bing API",role:"\u65B0\u805E\u7DDA\u7D22\u6AA2\u7D22",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"\u6458\u8981\u8207\u89C0\u9EDE\u6574\u7406",url:"https://ai.google.dev/",anchorTarget:""},{name:"Firebase Cloud Firestore",role:"\u5373\u6642\u8CC7\u6599\u5EAB\u8207\u72C0\u614B\u66AB\u5B58",url:"https://firebase.google.com/docs/firestore",anchorTarget:""},{name:"GitHub Actions / Pages",role:"\u5B9A\u671F\u6B78\u6A94\u540C\u6B65\u8207\u975C\u614B\u8A17\u7BA1",url:"https://docs.github.com/pages",anchorTarget:""},{name:"Noto Fonts",role:"\u7E41\u9AD4\u4E2D\u6587\u896F\u7DDA\u8207\u7121\u896F\u7DDA\u6392\u7248",url:"https://fonts.google.com/noto",anchorTarget:""},{name:"\u5404\u516C\u958B\u65B0\u805E\u5A92\u9AD4",role:"\u8DF3\u8F49\u81F3\u4E0B\u65B9\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let S=null,T=null,M=null,P=null;const z=new Set,Y=new Set;function Bt(){T&&(T.disconnect(),T=null),M&&(M.disconnect(),M=null)}function O(){const t=document.getElementById("story-scroll-sentinel");!t||typeof IntersectionObserver!="function"||(T=new IntersectionObserver(e=>{e.some(n=>n.isIntersecting)&&(T&&(T.disconnect(),T=null),Nt())},{rootMargin:"420px 0px",threshold:0}),T.observe(t))}function Nt(){if(i.view==="live"){const t=nt(),e=Math.max(18,Number(i.visibleStoryCount)||18);if(t.length>e){i.visibleStoryCount=e+18,H();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(e+18,Number(i.visibleStoryCount)||18),H())});return}if(i.view==="topics"){const t=st(),e=Math.max(16,Number(i.visibleTopicCount)||16);t.length>e&&(i.visibleTopicCount=e+16,H());return}if(i.view==="timeline"){const t=Math.max(36,Number(i.visibleTimelineCount)||36),e=it(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?e.filter(a=>a.weight>=n).length:e.length)>t){i.visibleTimelineCount=t+36,H();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(a=>{a>0&&(i.visibleTimelineCount=Math.max(t+36,Number(i.visibleTimelineCount)||36),H())})}}function dt(t,e){if(!t||!e||z.has(e)||typeof window.TonerApp?.preloadCoverForItem!="function")return;z.add(e);const n=()=>{window.TonerApp.preloadCoverForItem(t,e,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function pt(t,e){if(!t||!e||Y.has(e))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;Y.add(e);const s=()=>{n(t,e)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function I(t,e=""){const n=String(t||"").trim();return n?`<span class="${["soft-pill",typeof B=="function"?B(n):"tone-0",e].filter(Boolean).join(" ")}">${o(n)}</span>`:""}function W(t){return t.length?`<div class="tag-row">${t.map(e=>I(`#${e}`,"tag-chip")).join("")}</div>`:""}function ut(t){const e=!!(t&&typeof t=="object"&&t.immediate);if(!m.navInner)return;S||(S=m.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),S.className="pub-tab-indicator",S.setAttribute("aria-hidden","true"),S.parentElement||m.navInner.appendChild(S));const n=m.viewButtons.find(r=>r.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),a=Math.max(16,Math.round(n.offsetWidth-20));if(e){S.classList.add("is-repositioning"),S.style.setProperty("--indicator-w",`${a}px`),S.style.setProperty("--indicator-x",`${s}px`),S.offsetWidth,S.classList.remove("is-repositioning");return}S.style.setProperty("--indicator-w",`${a}px`),S.style.setProperty("--indicator-x",`${s}px`)}function Pt(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const t=document.getElementById("theme-color-meta");t&&t.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const e of m.prefButtons){const n=e.getAttribute("data-pref"),s=e.getAttribute("data-value"),a=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;e.setAttribute("aria-pressed",a?"true":"false")}Tt({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&H()}function G(){const t=i.defaultCategoryList||[];return t.length?t.every(e=>i.activeCategories.has(e)):!0}function Ft(){const t=i.view==="about",e=G();for(const n of m.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");m.catAllButton&&(m.catAllButton.setAttribute("aria-pressed",e?"true":"false"),m.catAllButton.classList.toggle("is-active",e));for(const n of m.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),a=!e&&Ct(s);n.setAttribute("aria-pressed",a?"true":"false"),n.classList.toggle("is-active",a)}m.categoryBar&&(m.categoryBar.hidden=t),m.controlsWrap&&(m.controlsWrap.hidden=t),m.zoomBar&&(m.zoomBar.hidden=i.view!=="timeline");for(const n of m.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(ut)}function Dt(t,e){if(!_(t))return"";const n=`\u8A2A\u554F${String(e||"\u539F\u7AD9").trim()}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${o(t)}" target="_blank" rel="noopener noreferrer">${o(n)}</a>`}function Z(t){const e=_(t.url)?t.url:"",n=String(t.source||"\u65B0\u805E\u4F86\u6E90").trim(),s=String(t.title||e||"\u67E5\u770B\u5831\u5C0E").trim(),r=`
      <span class="related-report-pub soft-pill ${typeof B=="function"?B(n):"tone-0"}" title="${o(n)}">${o(n)}</span>
      <span class="related-report-title">${o(s)}</span>
    `;return e?`
        <a class="related-report-item" href="${o(e)}" target="_blank" rel="noopener noreferrer" title="${o(`${n}\uFF1A${s}`)}">
          ${r}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${o(`${n}\uFF1A${s}`)}">
        ${r}
      </div>
    `}function jt(t){return!t||!t.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${o(t.fp)}" data-open-edition-fp="${o(t.fp)}" title="${o(t.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${o(t.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Rt(t){if(!t||typeof t!="object")return"";const e=String(t.fp||"").trim();if(!e)return"";const n=(i.articles||[]).find(u=>String(u?.fp||"").trim()===e)||null,s=String(t.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),a=String(t.article_file||n?.article_file||"").trim(),r=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(a)&&!a.includes("..")?a:"",p=t.published_at?A(t.published_at):"",l=p?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${p}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${o(e)}" data-open-edition-fp="${o(e)}"${r?` data-open-edition-file="${o(r)}"`:""} title="${o(s)}">
          <span class="topic-edition-badge">${o(l)}</span>
          <span class="topic-edition-title">${o(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function qt(t,e){if(!Array.isArray(t)||!t.length)return"";const n=String(e||""),s=t.filter(r=>{if(!r||typeof r!="object")return!1;const p=String(r.note||r.update_note||"").trim();return p?!n.includes(p):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(r=>{const p=String(r.note||r.update_note||"").trim(),l=r.updated_at?A(r.updated_at):"",u=l?`\u5F8C\u7E8C\u9032\u5C55\u30FB${l}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${o(u)}</span></div>
            <div class="topic-perspective-content">${L(p,"topic-para")||`<p class="topic-para">${o(p)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}function j(t){const e=Number(t);return!Number.isFinite(e)||e<0?"\u2014":e>=1024?`${(e/1024).toFixed(2)} GB`:`${e.toFixed(1)} MB`}function Ut(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function mt(){const t=document.getElementById("metric-articles"),e=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),a=document.getElementById("metric-monthly-tokens"),r=document.getElementById("metric-monthly-note"),p=Ut();if(!t&&!p)return;const l=i.systemStatus,u=Mt(Date.now(),l?.daily_reset_hour??l?.quota_reset_hour??0);if(t)if(!l)t.textContent="\u2014",e&&(e.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${u.resetLabel}`),a&&(a.textContent="0 tokens"),r&&(r.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${u.resetLabel}`);else{const g=l.latest_edition||{},d=Number.isFinite(Number(l.edition_total_count))?Number(l.edition_total_count):(i.articles||[]).filter(b=>b&&N(b)==="edition").length,v=Date.now()-864e5;let y=0,f=0;for(const b of i.articles||[]){if(!b)continue;const k=new Date(b.published_at||"").getTime();(!Number.isFinite(k)||k>=v)&&(N(b)==="edition"?y+=1:f+=1)}const w=Array.isArray(l.recent_editions)?l.recent_editions:[],c=w.filter(b=>b&&b.date===u.cycleYYMMDD),h=c.length?c.reduce((b,k)=>b+Number(k.total_tokens||0),0):l.latest_edition?.date&&l.latest_edition.date!==u.cycleYYMMDD?0:Number(l.total_usage?.total_tokens||0),$=w.filter(b=>b&&String(b.date||"").startsWith(`${u.cycleYM}/`)),x=l.monthly_usage&&typeof l.monthly_usage=="object"&&Number.isFinite(Number(l.monthly_usage[u.cycleYM]))?Number(l.monthly_usage[u.cycleYM]):$.length?$.reduce((b,k)=>b+Number(k.total_tokens||0),0):l.latest_edition?.date&&!String(l.latest_edition.date).startsWith(`${u.cycleYM}/`)?0:Number(l.total_usage?.total_tokens||0);if(t.textContent=`${d} \u7BC7`,e&&(e.textContent=`${y} / ${f}`),n&&(n.textContent=`${Number(h||0).toLocaleString()} tokens`),s){const b=l.updated_at||g.generated_at;s.textContent=b?`\u672C\u65E5\u7528\u91CF\uFF08${u.resetLabel}\uFF09\xB7 ${A(b)}`:`\u672C\u65E5\u7528\u91CF\uFF08${u.resetLabel}\uFF09`}a&&(a.textContent=`${Number(x||0).toLocaleString()} tokens`),r&&(r.textContent=`\u672C\u6708\u7528\u91CF\uFF08${u.cycleYM} \xB7 ${u.resetLabel}\uFF09`)}if(p){const g=l?.storage||{},d=i.githubMeta,v=Number(g.quota_mb??g.total_mb??l?.repo_quota_mb??lt),y=Number.isFinite(v)&&v>0?v:lt,f=d&&typeof d.usedMb=="number"&&Number.isFinite(d.usedMb)?d.usedMb:Number(g.used_mb??l?.repo_used_mb??NaN);if(Number.isFinite(f)&&f>=0){const k=Math.min(y,f),C=Math.max(0,y-k),E=Math.min(100,Math.max(0,k/y*100));p.sourceEl.textContent=d?.fullName?`GitHub \xB7 ${d.fullName}`:"\u7CFB\u7D71\u7D00\u9304",p.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${j(k)}\uFF08${E.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${j(C)}\uFF08\u57FA\u6E96 ${j(y)}\uFF09`,p.fillEl.style.width=`${E.toFixed(1)}%`,p.trackEl.setAttribute("aria-valuenow",E.toFixed(1))}else p.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:"GitHub",p.figuresEl.textContent=`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${j(y)}\uFF09`,p.fillEl.style.width="0%",p.trackEl.setAttribute("aria-valuenow","0");const w=l?.updated_at||l?.latest_edition?.generated_at||d?.pushedAt||d?.updatedAt,c=w?A(w):"\u2014",h=i.syncMeta?.last_github_sync_at||l?.last_github_sync_at||d?.pushedAt||"",$=h?A(h):"\u5F85\u6BCF\u65E5\u540C\u6B65",x=String(g.retention_policy||l?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),b=String(l?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();p.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${c} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${$} \xB7 \u4FDD\u7559\uFF1A${x} \xB7 \u914D\u984D\uFF1A${b}`}}function ae(t,e){const n=o(t?.label||e),s=Array.isArray(t?.points)?t.points.map(r=>String(r||"").trim()).filter(Boolean):[],a=s.length?`<ul>${s.map(r=>`<li>${L(r,"side-point-para")||o(r)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${a}</div>`}function zt(){return`
      <div class="story-expanded-body" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5B8C\u6574\u5831\u5C0E\u5167\u5BB9">
        <div class="story-expanded-skeleton">
          <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
          <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
          <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
          <div class="perspectives-grid skeleton-perspectives-grid">
            <div class="side-box skeleton-side-box">
              <span class="skeleton-line skeleton-line--sm skeleton-w-35 skeleton-gap-lg"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-90 skeleton-gap-sm"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
            </div>
            <div class="side-box skeleton-side-box">
              <span class="skeleton-line skeleton-line--sm skeleton-w-35 skeleton-gap-lg"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-90 skeleton-gap-sm"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
            </div>
          </div>
        </div>
      </div>
    `}function Yt(t){const e=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null;let n=D(t);const s=et(t);if(e&&!e.isPrimarySource&&s&&_(s.url)){const w=s.url.replace(/\/+$/,"").toLowerCase();n.some(h=>String(h.url||"").replace(/\/+$/,"").toLowerCase()===w)||(n=[{source:s.publisher||"\u4E3B\u8981\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:s.url},...n])}const a=tt(t.perspectives),r=ft(a,"\u89C0\u9EDE\u6574\u7406"),p=n.length?`<div class="related-report-list">${n.map(w=>Z(w)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',l=q(t),u=W(l),g=Rt(t.previous_edition),d=L(t.background,"story-paragraph"),v=qt(t.updates,t.background),y=L(t.notice,"notice-paragraph"),f=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(t):"";return`
      <div class="story-expanded-body is-hydrating-in">
        ${u}
        ${g}
        ${d?`<div class="story-background">${d}</div>`:""}
        ${v}
        ${r}
        ${y?`<div class="notice-card"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${y}</div>`:""}
        ${f}
        <div class="sources-panel">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${n.length}\uFF09</span>
          ${p}
        </div>
      </div>
    `}function Ot(){if(!m.storyList)return;const t=ct.map((s,a)=>`<span class="pipeline-step">${o(s)}</span>${a<ct.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),e=_t.map(s=>s.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${o(s.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${o(s.name)}</strong>
              <span class="about-item-sub">${o(s.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${o(s.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${o(s.name)}</strong>
            <span class="about-item-sub">${o(s.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),n=Ht.map(s=>`
      <a class="about-item-card about-item-card--rss" href="${o(s.url)}" target="_blank" rel="noopener noreferrer" title="${o(`${s.name} \u2014 ${s.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${s.tag?I(s.tag,"badge"):""}
            <strong class="about-item-title">${o(s.name)}</strong>
          </div>
          <span class="about-item-url">${o(s.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join("");m.storyList.innerHTML=`
      <div class="about-stack">
        <section class="panel-card about-section">
          <h3 class="panel-title">\u7406\u5FF5\u8207\u539F\u5247</h3>
          <div class="about-principles-grid">
            <div class="about-principle-item">
              <strong class="about-principle-name">\u64DA\u4E8B\u76F4\u66F8</strong>
              <p class="about-principle-desc">\u6452\u9664\u6D6E\u8A87\u717D\u60C5\u8207\u60C5\u7DD2\u6E32\u67D3\uFF0C\u5E73\u5BE6\u8A18\u8F09\u4E8B\u5BE6\u672C\u672B\u8207\u516C\u5171\u8108\u7D61\u3002</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">\u517C\u807D\u5247\u660E</strong>
              <p class="about-principle-desc">\u5E73\u6B0A\u4E26\u9673\u591A\u5143\u7ACB\u5834\u8207\u5404\u65B9\u8AD6\u8FF0\uFF0C\u4E0D\u9810\u8A2D\u7D50\u8AD6\uFF0C\u7531\u8B80\u8005\u81EA\u70BA\u88C1\u65B7\u3002</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">\u5FAA\u8DE1\u6EAF\u6E90</strong>
              <p class="about-principle-desc">\u56B4\u683C\u6A19\u8A3B\u767C\u5E03\u6642\u6233\u8207\u539F\u59CB\u51FA\u8655\uFF0C\u78BA\u4FDD\u5831\u5C0E\u884C\u6587\u7686\u6709\u8DE1\u53EF\u5FAA\u3001\u5B58\u6848\u7559\u75D5\u3002</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">\u7121\u504F\u81EA\u52D5\u5F59\u7DE8</strong>
              <p class="about-principle-desc">\u7121\u4EBA\u904B\u4F5C\u3001\u6C92\u6709\u7BA1\u7406\u54E1\u4E3B\u89C0\u50BE\u5411\u7684\u5F59\u6574\u5831\u5C0E\uFF0C\u7D14\u7CB9\u4F9D\u53EF\u6EAF\u6E90\u65B0\u805E\u4E8B\u5BE6\u9032\u884C\u81EA\u52D5\u5316\u6574\u7406\u3002</p>
            </div>
          </div>
        </section>

        <section class="panel-card about-section">
          <h3 class="panel-title">\u6280\u8853\u6D41\u7A0B</h3>
          <div class="pipeline-flow" role="list" aria-label="\u6280\u8853\u6D41\u7A0B">${t}</div>
        </section>

        <section class="panel-card about-section system-status-section" aria-labelledby="status-title">
          <h3 id="status-title" class="panel-title">\u5831\u793E\u5370\u52D9\u8207\u5132\u5B58\u5EAB\u8A08\u91CF</h3>
          <div class="dashboard" aria-live="polite">
            <div class="metric">
              <span>\u8F09\u9304\u7BC7\u76EE</span>
              <strong id="metric-articles">\u2014</strong>
              <span id="metric-articles-note" class="status-note">\u591A\u6E90\u5F59\u6574\u7D2F\u7A4D</span>
            </div>
            <div class="metric">
              <span>\u9AD4\u4F8B\u5206\u4F48</span>
              <strong id="metric-modes">\u2014</strong>
              <span id="metric-modes-note" class="status-note">\u8FD1 24 \u5C0F\u6642\uFF08\u591A\u6E90\u5F59\u6574 / \u9078\u8B80\uFF09</span>
            </div>
            <div class="metric">
              <span>\u672C\u65E5\u8017\u7528\u5B57\u5143\u91CF</span>
              <strong id="metric-tokens">\u2014</strong>
              <span id="metric-updated" class="status-note"></span>
            </div>
            <div class="metric">
              <span>\u672C\u6708\u8A08\u91CF</span>
              <strong id="metric-monthly-tokens">\u2014</strong>
              <span id="metric-monthly-note" class="status-note">\u7576\u6708\u7D2F\u7A4D</span>
            </div>
          </div>
          <div id="standalone-storage-card" class="storage-metric-card" aria-label="\u5132\u5B58\u5EAB\u5BB9\u91CF">
            <div class="metric-head">
              <span class="storage-card-label">\u5132\u5B58\u5EAB\u5BB9\u91CF</span>
              <span class="storage-card-source" id="storage-card-source">GitHub</span>
            </div>
            <div class="storage-card-figures" id="storage-card-figures">\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014</div>
            <div class="repo-storage-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="storage-card-track">
              <div class="repo-storage-fill" id="storage-card-fill"></div>
            </div>
            <div class="repo-storage-meta" id="storage-card-meta">\u6700\u8FD1\u66F4\u65B0\uFF1A\u2014 \xB7 \u4FDD\u7559\uFF1A\u6EFE\u52D5\u6B78\u6A94 \xB7 \u914D\u984D\uFF1A\u6B63\u5E38</div>
          </div>
        </section>

        <section class="panel-card about-section">
          <h3 class="panel-title">\u611F\u8B1D\u8207\u5DE5\u5177</h3>
          <div class="about-cards-list">${e}</div>
        </section>

        <section id="about-media-rss-section" class="panel-card about-section">
          <h3 class="panel-title">\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE</h3>
          <div class="about-cards-list">${n}</div>
        </section>
      </div>
    `,mt()}function Wt(t,e){const n=new Date(t||"");if(Number.isNaN(n.getTime())){const g=i.editionDateYYMMDD||U();return{key:g,label:g,level:"day"}}const s=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}),a=Object.fromEntries(s.formatToParts(n).map(g=>[g.type,g.value])),r=Number(a.year),p=Number(a.month),l=Number(a.day),u=St[new Date(Date.UTC(r,p-1,l)).getUTCDay()]||"";if(e==="year")return{key:`${r}`,label:`${r} \u5E74`,level:"year"};if(e==="month")return{key:`${r}-${p}`,label:`${r} \u5E74 ${String(p).padStart(2,"0")} \u6708`,level:"month"};if(e==="week"){const g=Math.ceil((l+new Date(Date.UTC(r,p-1,1)).getUTCDay())/7);return{key:`${r}-${p}-W${g}`,label:`${r} \u5E74 ${String(p).padStart(2,"0")} \u6708 \u7B2C ${g} \u9031`,level:"week"}}return{key:`${r}-${p}-${l}`,label:`${r} \u5E74 ${String(p).padStart(2,"0")} \u6708 ${String(l).padStart(2,"0")} \u65E5\uFF08${u}\uFF09`,level:"day"}}function Gt(){if(!m.storyList)return;if(!i.feedsLoaded){m.storyList.innerHTML=V(5);return}const t=it();if(!t.length){m.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',m.zoomHint&&(m.zoomHint.textContent="");return}const e=t.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?t.filter(f=>f.weight>=n):t,a=!1;if(!s.length){const f=Math.max(...t.map(c=>c.weight)),w=new Set([...t].sort((c,h)=>h.weight-c.weight).slice(0,Math.min(3,e)).filter(c=>c.weight>=f*.85).map(c=>c.id));s=t.filter(c=>w.has(c.id)),a=!0}if(m.zoomHint){const f=e-s.length;n===0?m.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:a?m.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${e} \u500B\u7BC0\u9EDE`:m.zoomHint.textContent=f>0?`\u986F\u793A ${s.length} / ${e} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const r=s.length,p=Math.max(36,Number(i.visibleTimelineCount)||36),l=s.slice(0,p),u=r>l.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,g=t[e-1],d=g?.timestamp?F(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(g.timestamp)).replace(/-/g,"/")):F(i.editionDateYYMMDD||U());let v="";const y=l.map(f=>{const w=Wt(f.timestamp,i.timelineZoom),c=w.key!==v?(v=w.key,`<div class="chronicle-stamp chronicle-stamp--${w.level}" role="heading" aria-level="3">${o(w.label)}</div>`):"",h=[`chronicle-item--tier-${f.tier}`,f.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",f.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),$=[];f.inTopic&&$.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),f.isNewStage?$.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):f.updateCount>0&&$.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),f.outletCount>=3&&$.push(`<span class="chronicle-cue">${f.outletCount}\u6E90</span>`);const x=f.inTopic&&f.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${f.topicTitle}\uFF08\u6B0A\u91CD ${f.weight}\uFF09`:`${f.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${f.weight}\uFF09`;return`
          ${c}
          <div class="chronicle-item ${h}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${o(A(f.timestamp))}</span>
              ${I(f.category,"chronicle-cat-pill")}
              ${$.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${o(f.id)}" title="${o(x)}">${o(f.title)}</button>
          </div>
        `}).join("");m.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${y}
        ${u?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${o(d)}</div>
      </div>
    `,O()}function Zt(t){const e=D(t);if(e.length)return e;const n=Array.isArray(t.recent_titles)?t.recent_titles.map(a=>String(a||"").trim()).filter(Boolean):[],s=Array.isArray(t.sources)?t.sources.map(a=>String(a||"").trim()).filter(Boolean):[];return n.map((a,r)=>({source:s[r]||s[0]||"\u5A92\u9AD4\u4F86\u6E90",title:a,url:"",publishedAt:""}))}function ft(t,e="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${o(e)}</h4>
        <div class="topic-perspectives-list">
          ${t.map(n=>{const s=String(n?.actor||"").trim(),a=Array.isArray(n?.points)?n.points.map(u=>String(u||"").trim()).filter(Boolean):[],r=s&&typeof B=="function"?B(s):"tone-0",p=s?`<div class="topic-perspective-actor"><span class="soft-pill ${r}">${o(s)}</span></div>`:"",l=a.length?a.map(u=>`<p class="topic-para">${o(u)}</p>`).join(""):"";return!p&&!l?"":`
                <div class="topic-perspective-row">
                  ${p}
                  ${l?`<div class="topic-perspective-content">${l}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function Vt(t){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${t.map(e=>`
            <div class="topic-reflection-item">
              ${L(e,"topic-para")}
            </div>
          `).join("")}
        </div>
      </div>
    `}function Kt(){if(!m.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){m.storyList.innerHTML=V(4);return}const t=st();if(!t.length){const l=!G();m.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${l?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let e=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const l=t.findIndex((u,g)=>String(u.id||`topic-${g}`)===i.expandedTopicId);l>=e&&(e=l+4,i.visibleTopicCount=e)}const n=t.slice(0,e),s=t.length>n.length,a=n.map((l,u)=>{const g=String(l.id||`topic-${u}`),d=Number(l.report_count??l.hit_count??1),v=i.expandedTopicId===g,y=A(l.updated_at||l.created_at),f=`<time class="story-time">${o(y)}</time><span class="story-gradient-tag">${d} \u5247</span>`,w=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(l,g,"\u8B70\u984C",f):"";return`
          <button
            type="button"
            class="poker-topic-card ${v?"is-selected":""}"
            data-toggle-topic="${o(g)}"
            aria-expanded="${v?"true":"false"}"
          >
            ${w}
          </button>
        `}).join(""),r=t.find((l,u)=>String(l.id||`topic-${u}`)===i.expandedTopicId);let p="";if(r){const l=q(r),u=r.issue_title||r.title||"\u672A\u547D\u540D\u8B70\u984C",g=r.summary||r.context||r.latest_observation||"",d=Number(r.report_count??r.hit_count??1),v=It(r),y=Zt(r),f=r.perspectives??r.stances??r.viewpoints??null;let w=Et(f);if(!w.length&&v?.fp){const $=i.detailCache.get(v.fp)||(i.articles||[]).find(x=>String(x?.fp||"")===v.fp)||null;$?.perspectives&&(w=tt($.perspectives))}const c=Array.isArray(r.reflection)?r.reflection:[],h=y.length?`<div class="related-report-list">${y.map($=>Z($)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>';p=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${o(i.expandedTopicId)}">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${d} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time">${o(A(r.updated_at||r.created_at))}</time>
          </div>
          <h3 class="story-title topic-dossier-title">${o(u)}</h3>
          ${W(l)}
          ${g?`<div class="story-background">${L(g,"story-paragraph")}</div>`:""}
          ${jt(v)}
          <div class="story-expanded-body topic-expanded-body">
            ${ft(w)}
            ${Vt(c)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${y.length}\uFF09</span>
              ${h}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${o(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return m.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${a}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${p}
    `,n}function Jt(t,e=[]){const n=[...Array.isArray(e)?e:[],...Lt(t)];if(!n.length)return"";const s=new Set,a=[];for(const p of n){const l=String(p.url||"").replace(/\/+$/,"").toLowerCase();l&&!s.has(l)&&(s.add(l),a.push(p))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${a.slice(0,4).map(p=>Z({source:p.source||"\u76F8\u95DC\u5A92\u9AD4",title:p.title,url:p.url})).join("")}</div>`}function V(t=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:t},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function Qt(t,e){const n=Q(t),s=t.title||"\u672A\u547D\u540D\u9078\u8B80",a=A(t.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${o(e)}">
        <button type="button" class="digest-row-trigger" data-list-open="${o(e)}">
          ${I(n,"digest-cat-pill")}
          <span class="digest-row-title">${o(s)}</span>
          ${a?`<time class="digest-row-time story-time">${o(a)}</time>`:""}
        </button>
      </div>
    `}function gt(t,e,{expanded:n=!1}={}){const s=typeof at=="function"?at(t?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${o(e)}"
        ${s?`data-share-file="${o(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${o(t?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function Xt(t,e){const n=Q(t),s=D(t).length,a=t.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",r=X(t.background),p=A(t.published_at);return`
      <article class="list-two-line list-two-line--edition edition-preview-card" data-fp="${o(e)}">
        <button type="button" class="edition-card-trigger" data-list-open="${o(e)}">
          <div class="edition-card-meta">
            <span class="edition-kicker">\u591A\u6E90\u5F59\u6574</span>
            ${I(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${p?`<time class="edition-card-time story-time">${o(p)}</time>`:""}
          </div>
          <h3 class="edition-card-title">${o(a)}</h3>
          ${r?`<p class="edition-card-lead">${o(r)}</p>`:""}
        </button>
        <div class="edition-card-foot">
          ${gt(t,e,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${o(e)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </article>
    `}function K(t){if(!t)return;const e=t.closest("[data-external-media-card]");if(t.hidden=!0,e){e.classList.add("is-fallback-card");const n=e.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=e.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function J(t){if(t){for(const e of t.querySelectorAll("img[data-external-media-img]"))e.addEventListener("error",()=>K(e),{once:!0}),e.addEventListener("load",()=>{(e.naturalWidth<=1||e.naturalHeight<=1)&&K(e)},{once:!0}),e.complete&&e.naturalWidth===0&&K(e);for(const e of t.querySelectorAll("img[data-cover-fp]"))e.addEventListener("error",()=>{e.hidden=!0;const s=e.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const e of t.querySelectorAll("img[data-cover-bg-fp]"))e.addEventListener("error",()=>{e.hidden=!0;const n=e.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function ht(t,e,n,s=""){return`
      <div class="story-footer story-footer--reading${s?" has-share":""}">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${o(e)}" ${e?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${o(t)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${o(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </div>
    `}function te(t,e,n="",s=""){const a=N(t),r=window.TonerApp?.renderCoverSlotHtml,p=window.TonerApp?.renderExternalRelatedMediaHtml;if(a==="digest"){const x=t.background||t.digest||t.summary||"",b=et(t),k=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null,C=typeof p=="function"?p(t):"",E=L(x,"story-paragraph"),se=W(q(t)),ie=A(t.published_at),re=`<time class="story-time">${o(ie)}</time>`,oe=typeof r=="function"?r(t,e,"\u9078\u8B80",re):"",wt=[];k&&!k.isPrimarySource&&b&&_(b.url)&&wt.push({source:b.publisher||"\u539F\u59CB\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:b.url});const xt=Jt(t,wt),kt=!C&&b&&_(b.url);return`
        <article class="story-card list-active-card is-hydrating-in" data-fp="${o(e)}">
          ${oe}
          ${se}
          ${E?`<div class="story-lead">${E}</div>`:""}
          ${kt||C||xt?`
            <div class="story-footer story-footer--digest">
              ${kt?Dt(b.url,b.publisher):""}
              ${C}
              ${xt}
            </div>
          `:""}
          ${ht(e,n,s)}
        </article>
      `}const l=i.detailLoadingFp===e&&!i.detailCache.has(e),u=i.detailCache.has(e)?i.detailCache.get(e):t,g=!!i.editionDetailExpanded,d=D(u).length,v=X(u.background),y=A(u.published_at),f=`<time class="story-time">${o(y)}</time><span class="story-source-count">${d} \u5247\u4F86\u6E90</span>`,w=typeof r=="function"?r(u,e,"\u591A\u6E90\u5F59\u6574",f):"";let c="";l?c=`
        ${v?`<p class="story-lead">${o(v)}</p>`:""}
        ${zt()}
      `:g?c=Yt(u):v&&(c=`<p class="story-lead">${o(v)}</p>`);const h=i.highlightedFp===e,$=gt(u,e,{expanded:!0});return`
      <article class="story-card list-active-card ${g&&!l?"is-expanded":""} ${h?"is-share-target":""} is-hydrating-in" data-fp="${o(e)}">
        ${w}
        ${c}
        ${ht(e,n,s,$)}
      </article>
    `}function H(){if(!m.storyList)return;if(Bt(),m.editionHeading&&(m.editionHeading.textContent=At[i.view]||"\u65B0\u805E"),m.editionDate&&(m.editionDate.textContent=i.editionDateYYMMDD?F(i.editionDateYYMMDD):F(U())),i.view==="about")return Ot();if(i.view==="timeline")return Gt();if(i.view==="topics"){const d=Kt()||[];J(m.storyList),O();const v=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof v=="function"&&d.length){const y=new Map;d.forEach((c,h)=>{y.set(String(c.id||`topic-${h}`),c)});const f=c=>{const h=c?.getAttribute("data-toggle-topic")||"",$=y.get(h);!$||c.dataset.coverRequested==="1"||(c.dataset.coverRequested="1",v($,h).then(x=>{if(!x||Array.isArray(x)&&!x.length||i.view!=="topics")return;const b=c.querySelector(".story-gradient-cover");b&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(b,x,"",{isHero:!1})}))},w=[...m.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){M=new IntersectionObserver((c,h)=>{for(const $ of c)$.isIntersecting&&(h.unobserve($.target),f($.target))},{rootMargin:"260px 0px",threshold:0});for(const c of w)M.observe(c)}else w.slice(0,8).forEach(f)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){m.storyList.innerHTML=V(6);return}const t=nt();if(!t.length){const d=!G();m.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${d?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const e=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(e){const d=t.findIndex((v,y)=>String(v.fp||`item-${y}`)===e);d>=n&&(n=d+6,i.visibleStoryCount=n)}const s=t.slice(0,n),a=t.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,r=[];let p=[];const l=()=>{p.length&&(r.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${p.join("")}</div>`),p=[])},u=new Map;s.forEach((d,v)=>{const y=String(d.fp||`item-${v}`);if(u.set(y,d),i.activeItemFp===y){l();const f=v>0?t[v-1]:null,w=v<t.length-1?t[v+1]:null,c=f?String(f.fp||`item-${v-1}`):"",h=w?String(w.fp||`item-${v+1}`):"";r.push(te(d,y,c,h));return}N(d)==="edition"?(l(),r.push(Xt(d,y))):p.push(Qt(d,y))}),l(),a&&r.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>'),m.storyList.innerHTML=r.join(""),J(m.storyList),O();const g=[...m.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&g.length){M=new IntersectionObserver((v,y)=>{for(const f of v){if(!f.isIntersecting)continue;y.unobserve(f.target);const w=f.target.getAttribute("data-fp")||"",c=u.get(w);c&&(N(c)==="edition"?dt(c,w):pt(c,w))}},{rootMargin:"160px 0px",threshold:0});let d=0;for(const v of g){const y=v.getAttribute("data-fp")||"";y&&(v.classList.contains("edition-preview-card")?z.has(y)||M.observe(v):d<16&&!Y.has(y)&&(d+=1,M.observe(v)))}}if(e){const d=t.findIndex((h,$)=>String(h.fp||`item-${$}`)===e),v=d>=0?t[d]:null,y=v&&i.detailCache.has(e)?i.detailCache.get(e):v,f=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;y&&typeof f=="function"&&f(y,e).then(h=>{if(!h||Array.isArray(h)&&!h.length||i.activeItemFp!==e)return;const x=m.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(e)}"]`)?.querySelector(".story-gradient-cover");x&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(x,h,"",{isHero:!0})});const w=d>0?t[d-1]:null,c=d>=0&&d<t.length-1?t[d+1]:null;for(const[h,$]of[[c,d+1],[w,d-1]]){if(!h)continue;const x=String(h.fp||`item-${$}`);N(h)==="edition"?dt(h,x):pt(h,x)}}}function ee(t){switch(t){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function R(t){t&&(t.removeAttribute("role"),t.removeAttribute("tabindex"),t.removeAttribute("aria-expanded"),t.removeAttribute("aria-label"))}function vt(){const t=m.introEmergencyBlock,e=m.introEmergencyList,n=m.introEmergencyMeta,s=m.introEmergencyToggle,a=m.introEmergencyControls,r=m.introEmergencyCats,p=m.introEmergencyExpiredToggle;if(!t||!e)return;if(t.hidden=!1,!i.introEmergencyLoaded){t.classList.add("is-collapsed"),t.classList.remove("is-clickable"),R(t),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),a&&(a.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const l=i.introEmergencyError;if(l){t.classList.remove("is-collapsed","is-clickable"),R(t);const c=l.timestamp?A(l.timestamp):"";n&&(n.textContent=c?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${c}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),a&&(a.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${o(l.message||"NCDR CSV \u8B80\u53D6\u5931\u6557\u3002")}</p>
          <pre class="intro-emergency-error-detail">${o(`[ERROR LOG] ${l.timestamp||""}
URL: ${l.url||""}
Detail: ${l.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const u=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],g=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],d=u.filter(c=>c.isExpired).length;if(!i.introEmergencyExpanded){const c=u.length>0;if(t.classList.add("is-collapsed"),t.classList.toggle("is-clickable",c),c?(t.setAttribute("role","button"),t.setAttribute("tabindex","0"),t.setAttribute("aria-expanded","false"),t.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):R(t),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),a&&(a.hidden=!0),!g.length){n&&(n.textContent=d>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${d} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),e.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const h=g.length,x=((Number(i.introEmergencyTickerIdx)||0)%h+h)%h;i.introEmergencyTickerIdx=x;const b=g[x],k=b.summary||b.title||"";n&&(n.textContent=h>1?`\u751F\u6548\u4E2D ${h} \u5247 \xB7 ${x+1}/${h} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),e.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${h>1?"is-flipping":""}" data-ticker-index="${x}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${o(b.category)}</span>
            <p class="intro-emergency-ticker-summary">${o(k)}</p>
          </div>
        </div>
      `;return}t.classList.remove("is-collapsed","is-clickable"),R(t);const v=i.introEmergencyShowExpired?u:g,y=[];for(const c of v){const h=String(c?.category||"").trim();h&&!y.includes(h)&&y.push(h)}i.introEmergencyCategory!=="all"&&!y.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const f=typeof rt=="function"?rt():g,w=i.introEmergencyUpdatedAt?A(i.introEmergencyUpdatedAt):"";if(n){const c=g.length?`NCDR \u751F\u6548\u4E2D ${g.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=w?`${c} \xB7 \u66F4\u65B0 ${w}`:c}if(a){const c=u.length>0;if(a.hidden=!c,c){if(r){const h=[{value:"all",label:`\u5168\u90E8\uFF08${v.length}\uFF09`},...y.map($=>({value:$,label:`${$}\uFF08${v.filter(x=>x.category===$).length}\uFF09`}))];r.innerHTML=h.map($=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${o($.value)}" aria-pressed="${i.introEmergencyCategory===$.value?"true":"false"}">${o($.label)}</button>`).join("")}p&&(p.hidden=d===0,p.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),p.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${d}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!f.length){const c=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let h="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";c&&v.length>0?h="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&d>0&&(h=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${d} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),e.innerHTML=`<div class="intro-emergency-empty">${o(h)}</div>`;return}e.innerHTML=f.map(c=>{const h=c.updatedAt?`\u66F4\u65B0 ${A(c.updatedAt)}`:"",$=[c.author||c.source,h].filter(Boolean),x=c.effectiveStr||c.effective||"",b=c.expiresStr||c.expires||"",k=x&&b?`${x} \uFF5E ${b}`:x?`${x} \u8D77`:b?`\u81F3 ${b}`:"",C=c.cap_url||c.url||"",E=C&&_(C)?`<a class="intro-emergency-link" href="${o(C)}" target="_blank" rel="noopener noreferrer">\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197</a>`:"";return`
          <article class="intro-emergency-item ${c.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${o(c.category)}</span>
              ${c.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${o($.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${o(c.title)}</h3>
            ${k?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${o(k)}</p>`:""}
            ${c.summary?`<p class="intro-emergency-summary">${o(c.summary)}</p>`:""}
            ${E}
          </article>
        `}).join("")}function yt(){const t=m.introWeatherGrid,e=m.introWeatherMeta,n=m.introWeatherNote;if(!t)return;const s=i.introWeather;if(!s||!Array.isArray(s.days)||!s.days.length){if(e&&(e.textContent="Open-Meteo \xB7 \u5168\u81FA\u7D9C\u5408"),n&&(n.hidden=!0,n.textContent=""),!i.introWeatherLoaded){t.innerHTML=Array.from({length:7},(a,r)=>`
          <div class="intro-weather-day is-skeleton ${r===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}t.innerHTML='<div class="intro-weather-empty">\u66AB\u6642\u7121\u6CD5\u53D6\u5F97\u5168\u81FA\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002</div>';return}e&&(e.textContent=`${s.regionLabel||"\u5168\u81FA\u7D9C\u5408"} \xB7 ${s.source||"Open-Meteo"}`),n&&(s.summaryNote?(n.hidden=!1,n.textContent=s.summaryNote):(n.hidden=!0,n.textContent="")),t.innerHTML=s.days.slice(0,7).map(a=>{const r=Number.isFinite(Number(a.tempLow))&&Number.isFinite(Number(a.tempHigh))?`${a.tempLow}\xB0\u2013${a.tempHigh}\xB0`:"\u2014",p=Number.isFinite(Number(a.popMax))?`\u964D\u96E8 ${a.popMax}%`:"";return`
          <div class="intro-weather-day ${a.isToday?"is-today":""}">
            <span class="intro-weather-wd">${o(a.weekday||"")}</span>
            <span class="intro-weather-date">${o(a.dateLabel||a.date||"")}</span>
            ${ee(a.icon)}
            <span class="intro-weather-cond">${o(a.condition||"")}</span>
            <span class="intro-weather-temp">${o(r)}</span>
            ${p?`<span class="intro-weather-pop">${o(p)}</span>`:""}
          </div>
        `}).join("")}function bt(){const t=m.introSummaryBody,e=m.introSummaryMeta,n=m.introSummaryToggle,s=m.introSummaryFoot||document.getElementById("intro-summary-foot");if(!t)return;const a=i.introSummary;if(!a){if(e&&(e.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){t.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}t.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(e){const d=a.updated_at?` \xB7 ${A(a.updated_at)}`:"";e.textContent=`${a.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${d}`}const r=Array.isArray(a.highlights)?a.highlights:[],p=Array.isArray(a.full_sections)?a.full_sections:[],l=p.length>0;s&&(s.hidden=!l),n&&(n.hidden=!l,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const u=r.length?`<ul class="intro-summary-highlights">${r.slice(0,3).map(d=>`
          <li class="intro-summary-highlight-item">
            ${I(d.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${o(d.text||d.summary||"")}</span>
          </li>`).join("")}</ul>`:"",g=l?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${p.map(d=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${I(d.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${o(d.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${o(d.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";t.innerHTML=`
      <p class="intro-summary-lead">${o(a.lead_summary||"")}</p>
      ${u}
      ${g}
    `}function $t(){const t=m.introFocusList,e=m.introFocusMeta;if(!t)return;const n=typeof ot=="function"?ot(4):[];if(e&&(e.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),!n.length){if(!i.feedsLoaded){t.innerHTML=Array.from({length:4},()=>`
          <div class="intro-focus-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
            <div class="intro-focus-skeleton-lines">
              <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
              <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
            </div>
          </div>
        `).join("");return}t.innerHTML='<div class="intro-focus-empty">\u76EE\u524D\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const s=window.TonerApp?.renderGradientCoverCardHtml,a=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(t.innerHTML=n.map(r=>{const p=r.sourceItem||r,l=r.publishedAt?A(r.publishedAt):"",u=[];l&&u.push(`<time class="story-time">${o(l)}</time>`),r.outletCount>0&&u.push(`<span class="story-gradient-tag">${r.outletCount} \u5247</span>`);const g=u.join(""),d=typeof s=="function"?s(p,r.fp,r.category||"\u7126\u9EDE",g):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${o(r.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${o(r.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${g}</div>
                </div>
                <div class="story-gradient-cover-title">${o(r.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${o(r.fp)}">
            ${d}
          </button>
        `}).join(""),J(t),P&&(P.disconnect(),P=null),typeof a=="function"){const r=new Map;n.forEach(u=>{const g=String(u.fp||"").trim();g&&r.set(g,u)});const p=u=>{const g=u?.getAttribute("data-intro-focus-fp")||"",d=r.get(g);if(!d||u.dataset.coverRequested==="1")return;u.dataset.coverRequested="1";const v=d.sourceItem||d;a(v,g).then(y=>{if(!y||Array.isArray(y)&&!y.length)return;const f=u.querySelector(".story-gradient-cover");f&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(f,y,"",{isHero:!1})})},l=[...t.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&l.length){P=new IntersectionObserver((u,g)=>{for(const d of u)d.isIntersecting&&(g.unobserve(d.target),p(d.target))},{rootMargin:"280px 0px",threshold:0});for(const u of l)P.observe(u)}else l.forEach(p)}}function ne(){vt(),yt(),bt(),$t(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:Pt,syncNavUI:Ft,updateTabIndicator:ut,renderDashboard:mt,renderStories:H,renderIntroDashboard:ne,renderIntroEmergencyBlock:vt,renderIntroWeatherBlock:yt,renderIntroSummaryBlock:bt,renderIntroFocusBlock:$t})})();
