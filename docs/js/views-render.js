(()=>{const{VIEW_LABELS:He,WEEKDAY_LABELS:_e,state:i,els:f,isCategoryEnabled:Be,saveStoredPrefs:Ne,escapeHtml:l,formatParagraphsHtml:I,isSafeHttpUrl:P,getCategory:re,getSoftToneClass:D,getTags:G,getContentType:F,buildShortLead:oe,formatTime:A,formatFullEditionDate:U,getTaipeiTodayYYMMDD:Z,getResetAnchorInfo:Pe,normalizeSources:z,normalizeStructuredPerspectives:ae,parseTopicPerspectives:De,getDigestLink:le,getRelatedNewsLinks:Fe,findGeneratedEdition:je,getFilteredArticles:ce,getLongTermTopics:de,getTimelineNodes:pe,getFilteredEmergencyAlerts:ue,getIntroFocusItems:me,normalizeSafeArticleFile:fe,getCoreRssPublishers:ge,resolvePublisherInfo:O,resolvePublisherDisplayName:he}=window.TonerApp,ve=1024,ye=["RSS / Bing \u6AA2\u7D22","\u7BE9\u9078\u53BB\u91CD","AI \u6574\u7406","\u4E09\u5206\u652F\u5373\u6642\u8207\u6B78\u6A94","GitHub Pages \u6574\u5408","\u524D\u7AEF\u95B1\u8B80\u5668"],Re=[{name:"Bing / Google News RSS",role:"\u65B0\u805E\u7DDA\u7D22\u6AA2\u7D22",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"\u6458\u8981\u8207\u89C0\u9EDE\u6574\u7406",url:"https://ai.google.dev/",anchorTarget:""},{name:"GitHub Actions / Pages",role:"\u4E09\u5206\u652F\u81EA\u52D5\u6B78\u6A94\u8207\u975C\u614B\u8A17\u7BA1",url:"https://docs.github.com/pages",anchorTarget:""},{name:"Open-Meteo \xB7 NCDR",role:"\u5168\u81FA\u4E03\u65E5\u6C23\u8C61\u8207\u516C\u5171\u707D\u9632\u793A\u8B66",url:"https://open-meteo.com/",anchorTarget:""},{name:"Noto Fonts",role:"\u7E41\u9AD4\u4E2D\u6587\u896F\u7DDA\u8207\u7121\u896F\u7DDA\u6392\u7248",url:"https://fonts.google.com/noto",anchorTarget:""},{name:"\u5404\u516C\u958B\u65B0\u805E\u5A92\u9AD4",role:"\u8DF3\u8F49\u81F3\u4E0B\u65B9\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let S=null,H=null,_=null,j=null;const V=new Set,K=new Set;function qe(){H&&(H.disconnect(),H=null),_&&(_.disconnect(),_=null)}function J(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(H=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(H&&(H.disconnect(),H=null),Ue())},{rootMargin:"420px 0px",threshold:0}),H.observe(e))}function Ue(){if(i.view==="live"){const e=ce(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,N();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),N())});return}if(i.view==="topics"){const e=de(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,N());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=pe(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(o=>o.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,N();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(o=>{o>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),N())})}}function be(e,t){if(!e||!t||V.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;V.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function $e(e,t){if(!e||!t||K.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;K.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function B(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof D=="function"?D(n):"tone-0",t].filter(Boolean).join(" ")}">${l(n)}</span>`:""}function Q(e){return e.length?`<div class="tag-row">${e.map(t=>B(`#${t}`,"tag-chip")).join("")}</div>`:""}function we(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!f.navInner)return;S||(S=f.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),S.className="pub-tab-indicator",S.setAttribute("aria-hidden","true"),S.parentElement||f.navInner.appendChild(S));const n=f.viewButtons.find(r=>r.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),o=Math.max(16,Math.round(n.offsetWidth-20));if(t){S.classList.add("is-repositioning"),S.style.setProperty("--indicator-w",`${o}px`),S.style.setProperty("--indicator-x",`${s}px`),S.offsetWidth,S.classList.remove("is-repositioning");return}S.style.setProperty("--indicator-w",`${o}px`),S.style.setProperty("--indicator-x",`${s}px`)}function ze(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of f.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),o=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",o?"true":"false")}Ne({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&N()}function X(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function Oe(){const e=i.view==="about",t=X();for(const n of f.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");f.catAllButton&&(f.catAllButton.setAttribute("aria-pressed",t?"true":"false"),f.catAllButton.classList.toggle("is-active",t));for(const n of f.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),o=!t&&Be(s);n.setAttribute("aria-pressed",o?"true":"false"),n.classList.toggle("is-active",o)}f.categoryBar&&(f.categoryBar.hidden=e),f.controlsWrap&&(f.controlsWrap.hidden=e),f.zoomBar&&(f.zoomBar.hidden=i.view!=="timeline");for(const n of f.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(we)}function Ye(e,t){if(!P(e))return"";const s=`\u8A2A\u554F${(typeof he=="function"?he(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${l(e)}" target="_blank" rel="noopener noreferrer">${l(s)}</a>`}function ee(e){const t=P(e.url)?e.url:"",n=typeof O=="function"?O({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",o=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),r=n?.id||e.publisherId||s,a=`
      <span class="related-report-pub soft-pill ${typeof D=="function"?D(r):"tone-0"}" title="${l(s)}">${l(s)}</span>
      <span class="related-report-title">${l(o)}</span>
    `;return t?`
        <a class="related-report-item" href="${l(t)}" target="_blank" rel="noopener noreferrer" title="${l(`${s}\uFF1A${o}`)}">
          ${a}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${l(`${s}\uFF1A${o}`)}">
        ${a}
      </div>
    `}function We(e){return!e||!e.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(e.fp)}" data-open-edition-fp="${l(e.fp)}" title="${l(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${l(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Ge(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(u=>String(u?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),o=String(e.article_file||n?.article_file||"").trim(),r=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(o)&&!o.includes("..")?o:"",c=e.published_at?A(e.published_at):"",a=c?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${c}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(t)}" data-open-edition-fp="${l(t)}"${r?` data-open-edition-file="${l(r)}"`:""} title="${l(s)}">
          <span class="topic-edition-badge">${l(a)}</span>
          <span class="topic-edition-title">${l(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function ke(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(r=>{if(!r||typeof r!="object")return!1;const c=String(r.note||r.update_note||"").trim();return c?!n.includes(c):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(r=>{const c=String(r.note||r.update_note||"").trim(),a=r.updated_at?A(r.updated_at):"",u=a?`\u5F8C\u7E8C\u9032\u5C55\u30FB${a}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${l(u)}</span></div>
            <div class="topic-perspective-content">${I(c,"topic-para")||`<p class="topic-para">${l(c)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}function Y(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function Ze(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function xe(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),o=document.getElementById("metric-monthly-tokens"),r=document.getElementById("metric-monthly-note"),c=Ze();if(!e&&!c)return;const a=i.systemStatus,u=Pe(Date.now(),a?.daily_reset_hour??a?.quota_reset_hour??0);if(e)if(!a)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${u.resetLabel}`),o&&(o.textContent="0 tokens"),r&&(r.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${u.resetLabel}`);else{const g=a.latest_edition||{},p=Number.isFinite(Number(a.edition_total_count))?Number(a.edition_total_count):(i.articles||[]).filter(b=>b&&F(b)==="edition").length,v=Date.now()-864e5;let y=0,m=0;for(const b of i.articles||[]){if(!b)continue;const x=new Date(b.published_at||"").getTime();(!Number.isFinite(x)||x>=v)&&(F(b)==="edition"?y+=1:m+=1)}const w=Array.isArray(a.recent_editions)?a.recent_editions:[],d=w.filter(b=>b&&b.date===u.cycleYYMMDD),h=d.length?d.reduce((b,x)=>b+Number(x.total_tokens||0),0):a.latest_edition?.date&&a.latest_edition.date!==u.cycleYYMMDD?0:Number(a.total_usage?.total_tokens||0),$=w.filter(b=>b&&String(b.date||"").startsWith(`${u.cycleYM}/`)),k=a.monthly_usage&&typeof a.monthly_usage=="object"&&Number.isFinite(Number(a.monthly_usage[u.cycleYM]))?Number(a.monthly_usage[u.cycleYM]):$.length?$.reduce((b,x)=>b+Number(x.total_tokens||0),0):a.latest_edition?.date&&!String(a.latest_edition.date).startsWith(`${u.cycleYM}/`)?0:Number(a.total_usage?.total_tokens||0);if(e.textContent=`${p} \u7BC7`,t&&(t.textContent=`${y} / ${m}`),n&&(n.textContent=`${Number(h||0).toLocaleString()} tokens`),s){const b=a.updated_at||g.generated_at;s.textContent=b?`\u672C\u65E5\u7528\u91CF\uFF08${u.resetLabel}\uFF09\xB7 ${A(b)}`:`\u672C\u65E5\u7528\u91CF\uFF08${u.resetLabel}\uFF09`}o&&(o.textContent=`${Number(k||0).toLocaleString()} tokens`),r&&(r.textContent=`\u672C\u6708\u7528\u91CF\uFF08${u.cycleYM} \xB7 ${u.resetLabel}\uFF09`)}if(c){const g=a?.storage||{},p=i.githubMeta,v=Number(g.quota_mb??g.total_mb??a?.repo_quota_mb??ve),y=Number.isFinite(v)&&v>0?v:ve,m=p&&typeof p.usedMb=="number"&&Number.isFinite(p.usedMb)?p.usedMb:Number(g.used_mb??a?.repo_used_mb??NaN);if(Number.isFinite(m)&&m>=0){const x=Math.min(y,m),C=Math.max(0,y-x),T=Math.min(100,Math.max(0,x/y*100));c.sourceEl.textContent=p?.fullName?`GitHub \xB7 ${p.fullName}`:"\u7CFB\u7D71\u7D00\u9304",c.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${Y(x)}\uFF08${T.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${Y(C)}\uFF08\u57FA\u6E96 ${Y(y)}\uFF09`,c.fillEl.style.width=`${T.toFixed(1)}%`,c.trackEl.setAttribute("aria-valuenow",T.toFixed(1))}else c.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:"GitHub",c.figuresEl.textContent=`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${Y(y)}\uFF09`,c.fillEl.style.width="0%",c.trackEl.setAttribute("aria-valuenow","0");const w=a?.updated_at||a?.latest_edition?.generated_at||p?.pushedAt||p?.updatedAt,d=w?A(w):"\u2014",h=a?.last_github_sync_at||p?.pushedAt||"",$=h?A(h):"\u5F85\u6BCF\u65E5\u540C\u6B65",k=String(g.retention_policy||a?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),b=String(a?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${d} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${$} \xB7 \u4FDD\u7559\uFF1A${k} \xB7 \u914D\u984D\uFF1A${b}`}}function ct(e,t){const n=l(e?.label||t),s=Array.isArray(e?.points)?e.points.map(r=>String(r||"").trim()).filter(Boolean):[],o=s.length?`<ul>${s.map(r=>`<li>${I(r,"side-point-para")||l(r)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${o}</div>`}function Ve(){return`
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
    `}function Ke(e){const t=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let n=z(e);const s=le(e);if(t&&!t.isPrimarySource&&s&&P(s.url)){const w=s.url.replace(/\/+$/,"").toLowerCase();n.some(h=>String(h.url||"").replace(/\/+$/,"").toLowerCase()===w)||(n=[{publisherId:s.publisherId||"",source:s.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:s.url},...n])}const o=ae(e.perspectives),r=Ae(o,"\u89C0\u9EDE\u6574\u7406"),c=n.length?`<div class="related-report-list">${n.map(w=>ee(w)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',a=G(e),u=Q(a),g=Ge(e.previous_edition),p=I(e.background,"story-paragraph"),v=ke(e.updates,e.background),y=I(e.notice,"notice-paragraph"),m=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"";return`
      <div class="story-expanded-body is-hydrating-in">
        ${u}
        ${g}
        ${p?`<div class="story-background">${p}</div>`:""}
        ${v}
        ${r}
        ${y?`<div class="notice-card"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${y}</div>`:""}
        ${m}
        <div class="sources-panel">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${n.length}\uFF09</span>
          ${c}
        </div>
      </div>
    `}function Je(){if(!f.storyList)return;const e=ye.map((o,r)=>`<span class="pipeline-step">${l(o)}</span>${r<ye.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),t=Re.map(o=>o.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${l(o.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${l(o.name)}</strong>
              <span class="about-item-sub">${l(o.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${l(o.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${l(o.name)}</strong>
            <span class="about-item-sub">${l(o.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),n=typeof ge=="function"?ge():[],s=n.length?n.map(o=>`
      <a class="about-item-card about-item-card--rss" href="${l(o.url)}" target="_blank" rel="noopener noreferrer" title="${l(`${o.name} \u2014 ${o.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${o.tag?B(o.tag,"badge"):""}
            <strong class="about-item-title">${l(o.name)}</strong>
          </div>
          <span class="about-item-url">${l(o.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';f.storyList.innerHTML=`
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
          <div class="pipeline-flow" role="list" aria-label="\u6280\u8853\u6D41\u7A0B">${e}</div>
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
          <div class="about-cards-list">${t}</div>
        </section>

        <section id="about-media-rss-section" class="panel-card about-section">
          <h3 class="panel-title">\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE</h3>
          <div class="about-cards-list">${s}</div>
        </section>
      </div>
    `,xe()}function Qe(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const g=i.editionDateYYMMDD||Z();return{key:g,label:g,level:"day"}}const s=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}),o=Object.fromEntries(s.formatToParts(n).map(g=>[g.type,g.value])),r=Number(o.year),c=Number(o.month),a=Number(o.day),u=_e[new Date(Date.UTC(r,c-1,a)).getUTCDay()]||"";if(t==="year")return{key:`${r}`,label:`${r} \u5E74`,level:"year"};if(t==="month")return{key:`${r}-${c}`,label:`${r} \u5E74 ${String(c).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const g=Math.ceil((a+new Date(Date.UTC(r,c-1,1)).getUTCDay())/7);return{key:`${r}-${c}-W${g}`,label:`${r} \u5E74 ${String(c).padStart(2,"0")} \u6708 \u7B2C ${g} \u9031`,level:"week"}}return{key:`${r}-${c}-${a}`,label:`${r} \u5E74 ${String(c).padStart(2,"0")} \u6708 ${String(a).padStart(2,"0")} \u65E5\uFF08${u}\uFF09`,level:"day"}}function Xe(){if(!f.storyList)return;if(!i.feedsLoaded){f.storyList.innerHTML=te(5);return}const e=pe();if(!e.length){f.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',f.zoomHint&&(f.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(m=>m.weight>=n):e,o=!1;if(!s.length){const m=Math.max(...e.map(d=>d.weight)),w=new Set([...e].sort((d,h)=>h.weight-d.weight).slice(0,Math.min(3,t)).filter(d=>d.weight>=m*.85).map(d=>d.id));s=e.filter(d=>w.has(d.id)),o=!0}if(f.zoomHint){const m=t-s.length;n===0?f.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:o?f.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:f.zoomHint.textContent=m>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const r=s.length,c=Math.max(36,Number(i.visibleTimelineCount)||36),a=s.slice(0,c),u=r>a.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,g=e[t-1],p=g?.timestamp?U(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(g.timestamp)).replace(/-/g,"/")):U(i.editionDateYYMMDD||Z());let v="";const y=a.map(m=>{const w=Qe(m.timestamp,i.timelineZoom),d=w.key!==v?(v=w.key,`<div class="chronicle-stamp chronicle-stamp--${w.level}" role="heading" aria-level="3">${l(w.label)}</div>`):"",h=[`chronicle-item--tier-${m.tier}`,m.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",m.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),$=[];m.inTopic&&$.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),m.isNewStage?$.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):m.updateCount>0&&$.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),m.outletCount>=3&&$.push(`<span class="chronicle-cue">${m.outletCount}\u6E90</span>`);const k=m.inTopic&&m.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${m.topicTitle}\uFF08\u6B0A\u91CD ${m.weight}\uFF09`:`${m.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${m.weight}\uFF09`;return`
          ${d}
          <div class="chronicle-item ${h}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${l(A(m.timestamp))}</span>
              ${B(m.category,"chronicle-cat-pill")}
              ${$.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${l(m.id)}" title="${l(k)}">${l(m.title)}</button>
          </div>
        `}).join("");f.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${y}
        ${u?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${l(p)}</div>
      </div>
    `,J()}function et(e){const t=z(e);if(t.length)return t;const n=Array.isArray(e.recent_titles)?e.recent_titles.map(r=>String(r||"").trim()).filter(Boolean):[],s=Array.isArray(e.sources)?e.sources.map(r=>String(r||"").trim()).filter(Boolean):[],o=Array.isArray(e.publisher_ids)?e.publisher_ids.map(r=>String(r||"").trim()).filter(Boolean):[];return n.map((r,c)=>{const a=o[c]||s[c]||s[0]||"",u=typeof O=="function"?O(a,"",r):{id:"",displayName:a||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:u.id||o[c]||"",source:u.displayName||a||"\u5A92\u9AD4\u4F86\u6E90",title:r,url:"",publishedAt:""}})}function Ae(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${l(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),o=Array.isArray(n?.points)?n.points.map(u=>String(u||"").trim()).filter(Boolean):[],r=s&&typeof D=="function"?D(s):"tone-0",c=s?`<div class="topic-perspective-actor"><span class="soft-pill ${r}">${l(s)}</span></div>`:"",a=o.length?o.map(u=>`<p class="topic-para">${l(u)}</p>`).join(""):"";return!c&&!a?"":`
                <div class="topic-perspective-row">
                  ${c}
                  ${a?`<div class="topic-perspective-content">${a}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function tt(e){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${e.map(t=>`
            <div class="topic-reflection-item">
              ${I(t,"topic-para")}
            </div>
          `).join("")}
        </div>
      </div>
    `}function nt(){if(!f.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){f.storyList.innerHTML=te(4);return}const e=de();if(!e.length){const a=!X();f.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${a?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const a=e.findIndex((u,g)=>String(u.id||`topic-${g}`)===i.expandedTopicId);a>=t&&(t=a+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,o=n.map((a,u)=>{const g=String(a.id||`topic-${u}`),p=Number(a.report_count??a.hit_count??1),v=i.expandedTopicId===g,y=A(a.updated_at||a.created_at),m=`<time class="story-time">${l(y)}</time><span class="story-gradient-tag">${p} \u5247</span>`,w=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(a,g,"\u8B70\u984C",m):"";return`
          <button
            type="button"
            class="poker-topic-card ${v?"is-selected":""}"
            data-toggle-topic="${l(g)}"
            aria-expanded="${v?"true":"false"}"
          >
            ${w}
          </button>
        `}).join(""),r=e.find((a,u)=>String(a.id||`topic-${u}`)===i.expandedTopicId);let c="";if(r){const a=G(r),u=r.issue_title||r.title||"\u672A\u547D\u540D\u8B70\u984C",g=r.summary||r.context||r.latest_observation||"",p=Number(r.report_count??r.hit_count??1),v=je(r),y=et(r),m=v?.fp&&(i.detailCache.get(v.fp)||(i.articles||[]).find(E=>String(E?.fp||"")===v.fp))||null,w=r.perspectives??r.stances??r.viewpoints??null,d=De(w),h=m?.perspectives?ae(m.perspectives):[],$=[],k=new Map;for(const E of[...d,...h]){const L=String(E?.actor||"").trim(),R=Array.isArray(E?.points)?E.points.map(M=>String(M||"").trim()).filter(Boolean):[];if(!(!L&&!R.length))if(L&&k.has(L)){const M=k.get(L);for(const q of R)M.points.includes(q)||M.points.push(q)}else{const M={actor:L,points:[...new Set(R)]};$.push(M),L&&k.set(L,M)}}const b=String(m?.background||"").trim(),x=b?I(b,"story-paragraph"):"",C=m?.updates?ke(m.updates,b):"",T=Array.isArray(r.reflection)?r.reflection:[],ie=y.length?`<div class="related-report-list">${y.map(E=>ee(E)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>';c=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${l(i.expandedTopicId)}">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${p} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time">${l(A(r.updated_at||r.created_at))}</time>
          </div>
          <h3 class="story-title topic-dossier-title">${l(u)}</h3>
          ${Q(a)}
          ${g?`<div class="story-background">${I(g,"story-paragraph")}</div>`:""}
          ${We(v)}
          <div class="story-expanded-body topic-expanded-body">
            ${x?`<div class="topic-linked-edition-body"><h4 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h4><div class="story-background">${x}</div>${C}</div>`:""}
            ${Ae($,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${tt(T)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${y.length}\uFF09</span>
              ${ie}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${l(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return f.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${o}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${c}
    `,n}function st(e,t=[]){const n=[...Array.isArray(t)?t:[],...Fe(e)];if(!n.length)return"";const s=new Set,o=[];for(const c of n){const a=String(c.url||"").replace(/\/+$/,"").toLowerCase();a&&!s.has(a)&&(s.add(a),o.push(c))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${o.slice(0,4).map(c=>ee({publisherId:c.publisherId||c.publisher_id||"",source:c.source||"\u76F8\u95DC\u5A92\u9AD4",title:c.title,url:c.url})).join("")}</div>`}function te(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function it(e,t){const n=re(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",o=A(e.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${l(t)}">
        <button type="button" class="digest-row-trigger" data-list-open="${l(t)}">
          ${B(n,"digest-cat-pill")}
          <span class="digest-row-title">${l(s)}</span>
          ${o?`<time class="digest-row-time story-time">${l(o)}</time>`:""}
        </button>
      </div>
    `}function Se(e,t,{expanded:n=!1}={}){const s=typeof fe=="function"?fe(e?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${l(t)}"
        ${s?`data-share-file="${l(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${l(e?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function rt(e,t){const n=re(e),s=z(e).length,o=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",r=oe(e.background),c=A(e.published_at);return`
      <article class="list-two-line list-two-line--edition edition-preview-card" data-fp="${l(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${l(t)}">
          <div class="edition-card-meta">
            <span class="edition-kicker">\u591A\u6E90\u5F59\u6574</span>
            ${B(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${c?`<time class="edition-card-time story-time">${l(c)}</time>`:""}
          </div>
          <h3 class="edition-card-title">${l(o)}</h3>
          ${r?`<p class="edition-card-lead">${l(r)}</p>`:""}
        </button>
        <div class="edition-card-foot">
          ${Se(e,t,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${l(t)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </article>
    `}function ne(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function se(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>ne(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&ne(t)},{once:!0}),t.complete&&t.naturalWidth===0&&ne(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Ce(e,t,n,s=""){return`
      <div class="story-footer story-footer--reading${s?" has-share":""}">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${l(t)}" ${t?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${l(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${l(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </div>
    `}function ot(e,t,n="",s=""){const o=F(e),r=window.TonerApp?.renderCoverSlotHtml,c=window.TonerApp?.renderExternalRelatedMediaHtml;if(o==="digest"){const k=e.background||e.digest||e.summary||"",b=le(e),x=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,C=typeof c=="function"?c(e):"",T=I(k,"story-paragraph"),ie=Q(G(e)),E=A(e.published_at),L=`<time class="story-time">${l(E)}</time>`,R=typeof r=="function"?r(e,t,"\u9078\u8B80",L):"",M=[];x&&!x.isPrimarySource&&b&&P(b.url)&&M.push({publisherId:b.publisherId||"",source:b.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:b.url});const q=st(e,M),Ie=!C&&b&&P(b.url);return`
        <article class="story-card list-active-card is-hydrating-in" data-fp="${l(t)}">
          ${R}
          ${ie}
          ${T?`<div class="story-lead">${T}</div>`:""}
          ${Ie||C||q?`
            <div class="story-footer story-footer--digest">
              ${Ie?Ye(b.url,b.publisher):""}
              ${C}
              ${q}
            </div>
          `:""}
          ${Ce(t,n,s)}
        </article>
      `}const a=i.detailLoadingFp===t&&!i.detailCache.has(t),u=i.detailCache.has(t)?i.detailCache.get(t):e,g=!!i.editionDetailExpanded,p=z(u).length,v=oe(u.background),y=A(u.published_at),m=`<time class="story-time">${l(y)}</time><span class="story-source-count">${p} \u5247\u4F86\u6E90</span>`,w=typeof r=="function"?r(u,t,"\u591A\u6E90\u5F59\u6574",m):"";let d="";a?d=`
        ${v?`<p class="story-lead">${l(v)}</p>`:""}
        ${Ve()}
      `:g?d=Ke(u):v&&(d=`<p class="story-lead">${l(v)}</p>`);const h=i.highlightedFp===t,$=Se(u,t,{expanded:!0});return`
      <article class="story-card list-active-card ${g&&!a?"is-expanded":""} ${h?"is-share-target":""} is-hydrating-in" data-fp="${l(t)}">
        ${w}
        ${d}
        ${Ce(t,n,s,$)}
      </article>
    `}function N(){if(!f.storyList)return;if(qe(),f.editionHeading&&(f.editionHeading.textContent=He[i.view]||"\u65B0\u805E"),f.editionDate&&(f.editionDate.textContent=i.editionDateYYMMDD?U(i.editionDateYYMMDD):U(Z())),i.view==="about")return Je();if(i.view==="timeline")return Xe();if(i.view==="topics"){const p=nt()||[];se(f.storyList),J();const v=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof v=="function"&&p.length){const y=new Map;p.forEach((d,h)=>{y.set(String(d.id||`topic-${h}`),d)});const m=d=>{const h=d?.getAttribute("data-toggle-topic")||"",$=y.get(h);!$||d.dataset.coverRequested==="1"||(d.dataset.coverRequested="1",v($,h).then(k=>{if(!k||Array.isArray(k)&&!k.length||i.view!=="topics")return;const b=d.querySelector(".story-gradient-cover");b&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(b,k,"",{isHero:!1})}))},w=[...f.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){_=new IntersectionObserver((d,h)=>{for(const $ of d)$.isIntersecting&&(h.unobserve($.target),m($.target))},{rootMargin:"260px 0px",threshold:0});for(const d of w)_.observe(d)}else w.slice(0,8).forEach(m)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){f.storyList.innerHTML=te(6);return}const e=ce();if(!e.length){const p=!X();f.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${p?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const p=e.findIndex((v,y)=>String(v.fp||`item-${y}`)===t);p>=n&&(n=p+6,i.visibleStoryCount=n)}const s=e.slice(0,n),o=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,r=[];let c=[];const a=()=>{c.length&&(r.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${c.join("")}</div>`),c=[])},u=new Map;s.forEach((p,v)=>{const y=String(p.fp||`item-${v}`);if(u.set(y,p),i.activeItemFp===y){a();const m=v>0?e[v-1]:null,w=v<e.length-1?e[v+1]:null,d=m?String(m.fp||`item-${v-1}`):"",h=w?String(w.fp||`item-${v+1}`):"";r.push(ot(p,y,d,h));return}F(p)==="edition"?(a(),r.push(rt(p,y))):c.push(it(p,y))}),a(),o&&r.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>'),f.storyList.innerHTML=r.join(""),se(f.storyList),J();const g=[...f.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&g.length){_=new IntersectionObserver((v,y)=>{for(const m of v){if(!m.isIntersecting)continue;y.unobserve(m.target);const w=m.target.getAttribute("data-fp")||"",d=u.get(w);d&&(F(d)==="edition"?be(d,w):$e(d,w))}},{rootMargin:"160px 0px",threshold:0});let p=0;for(const v of g){const y=v.getAttribute("data-fp")||"";y&&(v.classList.contains("edition-preview-card")?V.has(y)||_.observe(v):p<16&&!K.has(y)&&(p+=1,_.observe(v)))}}if(t){const p=e.findIndex((h,$)=>String(h.fp||`item-${$}`)===t),v=p>=0?e[p]:null,y=v&&i.detailCache.has(t)?i.detailCache.get(t):v,m=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;y&&typeof m=="function"&&m(y,t).then(h=>{if(!h||Array.isArray(h)&&!h.length||i.activeItemFp!==t)return;const k=f.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");k&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(k,h,"",{isHero:!0})});const w=p>0?e[p-1]:null,d=p>=0&&p<e.length-1?e[p+1]:null;for(const[h,$]of[[d,p+1],[w,p-1]]){if(!h)continue;const k=String(h.fp||`item-${$}`);F(h)==="edition"?be(h,k):$e(h,k)}}}function at(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function W(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function Te(){const e=f.introEmergencyBlock,t=f.introEmergencyList,n=f.introEmergencyMeta,s=f.introEmergencyToggle,o=f.introEmergencyControls,r=f.introEmergencyCats,c=f.introEmergencyExpiredToggle;if(!e||!t)return;if(e.hidden=!1,!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),W(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),o&&(o.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const a=i.introEmergencyError;if(a){e.classList.remove("is-collapsed","is-clickable"),W(e);const d=a.timestamp?A(a.timestamp):"";n&&(n.textContent=d?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${d}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),o&&(o.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${l(a.message||"NCDR CSV \u8B80\u53D6\u5931\u6557\u3002")}</p>
          <pre class="intro-emergency-error-detail">${l(`[ERROR LOG] ${a.timestamp||""}
URL: ${a.url||""}
Detail: ${a.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const u=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],g=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],p=u.filter(d=>d.isExpired).length;if(!i.introEmergencyExpanded){const d=u.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",d),d?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):W(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),o&&(o.hidden=!0),!g.length){n&&(n.textContent=p>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${p} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const h=g.length,k=((Number(i.introEmergencyTickerIdx)||0)%h+h)%h;i.introEmergencyTickerIdx=k;const b=g[k],x=b.summary||b.title||"";n&&(n.textContent=h>1?`\u751F\u6548\u4E2D ${h} \u5247 \xB7 ${k+1}/${h} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${h>1?"is-flipping":""}" data-ticker-index="${k}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${l(b.category)}</span>
            <p class="intro-emergency-ticker-summary">${l(x)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),W(e);const v=i.introEmergencyShowExpired?u:g,y=[];for(const d of v){const h=String(d?.category||"").trim();h&&!y.includes(h)&&y.push(h)}i.introEmergencyCategory!=="all"&&!y.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const m=typeof ue=="function"?ue():g,w=i.introEmergencyUpdatedAt?A(i.introEmergencyUpdatedAt):"";if(n){const d=g.length?`NCDR \u751F\u6548\u4E2D ${g.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=w?`${d} \xB7 \u66F4\u65B0 ${w}`:d}if(o){const d=u.length>0;if(o.hidden=!d,d){if(r){const h=[{value:"all",label:`\u5168\u90E8\uFF08${v.length}\uFF09`},...y.map($=>({value:$,label:`${$}\uFF08${v.filter(k=>k.category===$).length}\uFF09`}))];r.innerHTML=h.map($=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${l($.value)}" aria-pressed="${i.introEmergencyCategory===$.value?"true":"false"}">${l($.label)}</button>`).join("")}c&&(c.hidden=p===0,c.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),c.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${p}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!m.length){const d=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let h="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";d&&v.length>0?h="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&p>0&&(h=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${p} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${l(h)}</div>`;return}t.innerHTML=m.map(d=>{const h=d.updatedAt?`\u66F4\u65B0 ${A(d.updatedAt)}`:"",$=[d.author||d.source,h].filter(Boolean),k=d.effectiveStr||d.effective||"",b=d.expiresStr||d.expires||"",x=k&&b?`${k} \uFF5E ${b}`:k?`${k} \u8D77`:b?`\u81F3 ${b}`:"",C=d.cap_url||d.url||"",T=C&&P(C)?`<a class="intro-emergency-link" href="${l(C)}" target="_blank" rel="noopener noreferrer">\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197</a>`:"";return`
          <article class="intro-emergency-item ${d.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${l(d.category)}</span>
              ${d.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${l($.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${l(d.title)}</h3>
            ${x?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${l(x)}</p>`:""}
            ${d.summary?`<p class="intro-emergency-summary">${l(d.summary)}</p>`:""}
            ${T}
          </article>
        `}).join("")}function Me(){const e=f.introWeatherGrid,t=f.introWeatherMeta,n=f.introWeatherNote;if(!e)return;const s=i.introWeather;if(!s||!Array.isArray(s.days)||!s.days.length){if(t&&(t.textContent="Open-Meteo \xB7 \u5168\u81FA\u7D9C\u5408"),n&&(n.hidden=!0,n.textContent=""),!i.introWeatherLoaded){e.innerHTML=Array.from({length:7},(o,r)=>`
          <div class="intro-weather-day is-skeleton ${r===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}e.innerHTML='<div class="intro-weather-empty">\u66AB\u6642\u7121\u6CD5\u53D6\u5F97\u5168\u81FA\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002</div>';return}t&&(t.textContent=`${s.regionLabel||"\u5168\u81FA\u7D9C\u5408"} \xB7 ${s.source||"Open-Meteo"}`),n&&(s.summaryNote?(n.hidden=!1,n.textContent=s.summaryNote):(n.hidden=!0,n.textContent="")),e.innerHTML=s.days.slice(0,7).map(o=>{const r=Number.isFinite(Number(o.tempLow))&&Number.isFinite(Number(o.tempHigh))?`${o.tempLow}\xB0\u2013${o.tempHigh}\xB0`:"\u2014",c=Number.isFinite(Number(o.popMax))?`\u964D\u96E8 ${o.popMax}%`:"";return`
          <div class="intro-weather-day ${o.isToday?"is-today":""}">
            <span class="intro-weather-wd">${l(o.weekday||"")}</span>
            <span class="intro-weather-date">${l(o.dateLabel||o.date||"")}</span>
            ${at(o.icon)}
            <span class="intro-weather-cond">${l(o.condition||"")}</span>
            <span class="intro-weather-temp">${l(r)}</span>
            ${c?`<span class="intro-weather-pop">${l(c)}</span>`:""}
          </div>
        `}).join("")}function Ee(){const e=f.introSummaryBody,t=f.introSummaryMeta,n=f.introSummaryToggle,s=f.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const o=i.introSummary;if(!o){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const p=o.updated_at?` \xB7 ${A(o.updated_at)}`:"";t.textContent=`${o.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${p}`}const r=Array.isArray(o.highlights)?o.highlights:[],c=Array.isArray(o.full_sections)?o.full_sections:[],a=c.length>0;s&&(s.hidden=!a),n&&(n.hidden=!a,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const u=r.length?`<ul class="intro-summary-highlights">${r.slice(0,3).map(p=>`
          <li class="intro-summary-highlight-item">
            ${B(p.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${l(p.text||p.summary||"")}</span>
          </li>`).join("")}</ul>`:"",g=a?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${c.map(p=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${B(p.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${l(p.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${l(p.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${l(o.lead_summary||"")}</p>
      ${u}
      ${g}
    `}function Le(){const e=f.introFocusList,t=f.introFocusMeta;if(!e)return;const n=typeof me=="function"?me(4):[];if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),!n.length){if(!i.feedsLoaded){e.innerHTML=Array.from({length:4},()=>`
          <div class="intro-focus-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
            <div class="intro-focus-skeleton-lines">
              <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
              <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
            </div>
          </div>
        `).join("");return}e.innerHTML='<div class="intro-focus-empty">\u76EE\u524D\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const s=window.TonerApp?.renderGradientCoverCardHtml,o=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(r=>{const c=r.sourceItem||r,a=r.publishedAt?A(r.publishedAt):"",u=[];a&&u.push(`<time class="story-time">${l(a)}</time>`),r.outletCount>0&&u.push(`<span class="story-gradient-tag">${r.outletCount} \u5247</span>`);const g=u.join(""),p=typeof s=="function"?s(c,r.fp,r.category||"\u7126\u9EDE",g):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${l(r.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${l(r.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${g}</div>
                </div>
                <div class="story-gradient-cover-title">${l(r.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${l(r.fp)}">
            ${p}
          </button>
        `}).join(""),se(e),j&&(j.disconnect(),j=null),typeof o=="function"){const r=new Map;n.forEach(u=>{const g=String(u.fp||"").trim();g&&r.set(g,u)});const c=u=>{const g=u?.getAttribute("data-intro-focus-fp")||"",p=r.get(g);if(!p||u.dataset.coverRequested==="1")return;u.dataset.coverRequested="1";const v=p.sourceItem||p;o(v,g).then(y=>{if(!y||Array.isArray(y)&&!y.length)return;const m=u.querySelector(".story-gradient-cover");m&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(m,y,"",{isHero:!1})})},a=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&a.length){j=new IntersectionObserver((u,g)=>{for(const p of u)p.isIntersecting&&(g.unobserve(p.target),c(p.target))},{rootMargin:"280px 0px",threshold:0});for(const u of a)j.observe(u)}else a.forEach(c)}}function lt(){Te(),Me(),Ee(),Le(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:ze,syncNavUI:Oe,updateTabIndicator:we,renderDashboard:xe,renderStories:N,renderIntroDashboard:lt,renderIntroEmergencyBlock:Te,renderIntroWeatherBlock:Me,renderIntroSummaryBlock:Ee,renderIntroFocusBlock:Le})})();
