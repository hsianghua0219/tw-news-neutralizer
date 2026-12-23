(()=>{const{VIEW_LABELS:He,WEEKDAY_LABELS:_e,state:i,els:f,isCategoryEnabled:Be,saveStoredPrefs:Ne,escapeHtml:a,formatParagraphsHtml:H,isSafeHttpUrl:F,getCategory:re,getSoftToneClass:j,getTags:Z,getContentType:R,buildShortLead:oe,formatTime:A,formatFullEditionDate:Y,getTaipeiTodayYYMMDD:V,getResetAnchorInfo:Pe,normalizeSources:z,normalizeStructuredPerspectives:ae,parseTopicPerspectives:De,getDigestLink:le,getRelatedNewsLinks:Fe,findGeneratedEdition:je,getFilteredArticles:ce,getLongTermTopics:de,getTimelineNodes:pe,getFilteredEmergencyAlerts:ue,getIntroFocusItems:me,normalizeSafeArticleFile:fe,getCoreRssPublishers:ge,resolvePublisherInfo:O,resolvePublisherDisplayName:he}=window.TonerApp,ve=1024,ye=["RSS / Bing \u6AA2\u7D22","\u7BE9\u9078\u53BB\u91CD","AI \u6574\u7406","\u4E09\u5206\u652F\u5373\u6642\u8207\u6B78\u6A94","GitHub Pages \u6574\u5408","\u524D\u7AEF\u95B1\u8B80\u5668"],Re=[{name:"Bing / Google News RSS",role:"\u65B0\u805E\u7DDA\u7D22\u6AA2\u7D22",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"\u6458\u8981\u8207\u89C0\u9EDE\u6574\u7406",url:"https://ai.google.dev/",anchorTarget:""},{name:"GitHub Actions / Pages",role:"\u4E09\u5206\u652F\u81EA\u52D5\u6B78\u6A94\u8207\u975C\u614B\u8A17\u7BA1",url:"https://docs.github.com/pages",anchorTarget:""},{name:"Open-Meteo \xB7 NCDR",role:"\u5168\u81FA\u4E03\u65E5\u6C23\u8C61\u8207\u516C\u5171\u707D\u9632\u793A\u8B66",url:"https://open-meteo.com/",anchorTarget:""},{name:"Noto Fonts",role:"\u7E41\u9AD4\u4E2D\u6587\u896F\u7DDA\u8207\u7121\u896F\u7DDA\u6392\u7248",url:"https://fonts.google.com/noto",anchorTarget:""},{name:"\u5404\u516C\u958B\u65B0\u805E\u5A92\u9AD4",role:"\u8DF3\u8F49\u81F3\u4E0B\u65B9\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let T=null,_=null,B=null,q=null;const K=new Set,J=new Set;function qe(){_&&(_.disconnect(),_=null),B&&(B.disconnect(),B=null)}function Q(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(_=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(_&&(_.disconnect(),_=null),Ue())},{rootMargin:"420px 0px",threshold:0}),_.observe(e))}function Ue(){if(i.view==="live"){const e=ce(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,P();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),P())});return}if(i.view==="topics"){const e=de(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,P());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=pe(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(o=>o.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,P();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(o=>{o>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),P())})}}function be(e,t){if(!e||!t||K.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;K.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function $e(e,t){if(!e||!t||J.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;J.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function N(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof j=="function"?j(n):"tone-0",t].filter(Boolean).join(" ")}">${a(n)}</span>`:""}function X(e){return e.length?`<div class="tag-row">${e.map(t=>N(`#${t}`,"tag-chip")).join("")}</div>`:""}function we(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!f.navInner)return;T||(T=f.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),T.className="pub-tab-indicator",T.setAttribute("aria-hidden","true"),T.parentElement||f.navInner.appendChild(T));const n=f.viewButtons.find(r=>r.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),o=Math.max(16,Math.round(n.offsetWidth-20));if(t){T.classList.add("is-repositioning"),T.style.setProperty("--indicator-w",`${o}px`),T.style.setProperty("--indicator-x",`${s}px`),T.offsetWidth,T.classList.remove("is-repositioning");return}T.style.setProperty("--indicator-w",`${o}px`),T.style.setProperty("--indicator-x",`${s}px`)}function Ye(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of f.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),o=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",o?"true":"false")}Ne({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&P()}function ee(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function ze(){const e=i.view==="about",t=ee();for(const n of f.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");f.catAllButton&&(f.catAllButton.setAttribute("aria-pressed",t?"true":"false"),f.catAllButton.classList.toggle("is-active",t));for(const n of f.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),o=!t&&Be(s);n.setAttribute("aria-pressed",o?"true":"false"),n.classList.toggle("is-active",o)}f.categoryBar&&(f.categoryBar.hidden=e),f.controlsWrap&&(f.controlsWrap.hidden=e),f.zoomBar&&(f.zoomBar.hidden=i.view!=="timeline");for(const n of f.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(we)}function Oe(e,t){if(!F(e))return"";const s=`\u8A2A\u554F${(typeof he=="function"?he(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${a(e)}" target="_blank" rel="noopener noreferrer">${a(s)}</a>`}function te(e){const t=F(e.url)?e.url:"",n=typeof O=="function"?O({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",o=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),r=n?.id||e.publisherId||s,l=`
      <span class="related-report-pub soft-pill ${typeof j=="function"?j(r):"tone-0"}" title="${a(s)}">${a(s)}</span>
      <span class="related-report-title">${a(o)}</span>
    `;return t?`
        <a class="related-report-item" href="${a(t)}" target="_blank" rel="noopener noreferrer" title="${a(`${s}\uFF1A${o}`)}">
          ${l}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${a(`${s}\uFF1A${o}`)}">
        ${l}
      </div>
    `}function We(e){return!e||!e.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${a(e.fp)}" data-open-edition-fp="${a(e.fp)}" title="${a(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${a(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Ge(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(u=>String(u?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),o=String(e.article_file||n?.article_file||"").trim(),r=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(o)&&!o.includes("..")?o:"",d=e.published_at?A(e.published_at):"",l=d?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${d}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${a(t)}" data-open-edition-fp="${a(t)}"${r?` data-open-edition-file="${a(r)}"`:""} title="${a(s)}">
          <span class="topic-edition-badge">${a(l)}</span>
          <span class="topic-edition-title">${a(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function ke(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(r=>{if(!r||typeof r!="object")return!1;const d=String(r.note||r.update_note||"").trim();return d?!n.includes(d):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(r=>{const d=String(r.note||r.update_note||"").trim(),l=r.updated_at?A(r.updated_at):"",u=l?`\u5F8C\u7E8C\u9032\u5C55\u30FB${l}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${a(u)}</span></div>
            <div class="topic-perspective-content">${H(d,"topic-para")||`<p class="topic-para">${a(d)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}function W(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function Ze(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function xe(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),o=document.getElementById("metric-monthly-tokens"),r=document.getElementById("metric-monthly-note"),d=Ze();if(!e&&!d)return;const l=i.systemStatus,u=Pe(Date.now(),l?.daily_reset_hour??l?.quota_reset_hour??0);if(e)if(!l)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${u.resetLabel}`),o&&(o.textContent="0 tokens"),r&&(r.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${u.resetLabel}`);else{const h=l.latest_edition||{},p=Number.isFinite(Number(l.edition_total_count))?Number(l.edition_total_count):(i.articles||[]).filter(k=>k&&R(k)==="edition").length,v=Date.now()-864e5;let y=0,m=0;for(const k of i.articles||[]){if(!k)continue;const E=new Date(k.published_at||"").getTime();(!Number.isFinite(E)||E>=v)&&(R(k)==="edition"?y+=1:m+=1)}const $=Array.isArray(l.recent_editions)?l.recent_editions:[],c=k=>String(k?.cycle_date||k?.date||"").trim(),g=c(l.latest_edition),b=$.filter(k=>k&&c(k)===u.cycleYYMMDD),w=b.reduce((k,E)=>k+Number(E.total_tokens||0),0),x=l.daily_usage&&typeof l.daily_usage=="object"?l.daily_usage[u.cycleYYMMDD]:void 0,S=x!==void 0&&Number.isFinite(Number(x))?Math.max(Number(x),w):b.length?w:g&&g!==u.cycleYYMMDD?0:Number(l.total_usage?.total_tokens||0),C=$.filter(k=>k&&c(k).startsWith(`${u.cycleYM}/`)),M=C.reduce((k,E)=>k+Number(E.total_tokens||0),0),D=l.monthly_usage&&typeof l.monthly_usage=="object"?l.monthly_usage[u.cycleYM]:void 0,L=D!==void 0&&Number.isFinite(Number(D))?Math.max(Number(D),M):C.length?M:g&&!g.startsWith(`${u.cycleYM}/`)?0:Number(l.total_usage?.total_tokens||0);if(e.textContent=`${p} \u7BC7`,t&&(t.textContent=`${y} / ${m}`),n&&(n.textContent=`${Number(S||0).toLocaleString()} tokens`),s){const k=l.updated_at||h.generated_at;s.textContent=k?`\u672C\u65E5\u7528\u91CF\uFF08${u.resetLabel}\uFF09\xB7 ${A(k)}`:`\u672C\u65E5\u7528\u91CF\uFF08${u.resetLabel}\uFF09`}o&&(o.textContent=`${Number(L||0).toLocaleString()} tokens`),r&&(r.textContent=`\u672C\u6708\u7528\u91CF\uFF08${u.cycleYM} \xB7 ${u.resetLabel}\uFF09`)}if(d){const h=l?.storage||{},p=i.githubMeta,v=Number(h.quota_mb??h.total_mb??l?.repo_quota_mb??ve),y=Number.isFinite(v)&&v>0?v:ve,m=p&&typeof p.usedMb=="number"&&Number.isFinite(p.usedMb)?p.usedMb:Number(h.used_mb??l?.repo_used_mb??NaN);if(Number.isFinite(m)&&m>=0){const S=Math.min(y,m),C=Math.max(0,y-S),M=Math.min(100,Math.max(0,S/y*100));d.sourceEl.textContent=p?.fullName?`GitHub \xB7 ${p.fullName}`:"\u7CFB\u7D71\u7D00\u9304",d.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${W(S)}\uFF08${M.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${W(C)}\uFF08\u57FA\u6E96 ${W(y)}\uFF09`,d.fillEl.style.width=`${M.toFixed(1)}%`,d.trackEl.setAttribute("aria-valuenow",M.toFixed(1))}else d.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:"GitHub",d.figuresEl.textContent=`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${W(y)}\uFF09`,d.fillEl.style.width="0%",d.trackEl.setAttribute("aria-valuenow","0");const $=l?.updated_at||l?.latest_edition?.generated_at||p?.pushedAt||p?.updatedAt,c=$?A($):"\u2014",g=l?.last_github_sync_at||p?.pushedAt||"",b=g?A(g):"\u5F85\u6BCF\u65E5\u540C\u6B65",w=String(h.retention_policy||l?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),x=String(l?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();d.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${c} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${b} \xB7 \u4FDD\u7559\uFF1A${w} \xB7 \u914D\u984D\uFF1A${x}`}}function ct(e,t){const n=a(e?.label||t),s=Array.isArray(e?.points)?e.points.map(r=>String(r||"").trim()).filter(Boolean):[],o=s.length?`<ul>${s.map(r=>`<li>${H(r,"side-point-para")||a(r)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${o}</div>`}function Ve(){return`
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
    `}function Ke(e){const t=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let n=z(e);const s=le(e);if(t&&!t.isPrimarySource&&s&&F(s.url)){const $=s.url.replace(/\/+$/,"").toLowerCase();n.some(g=>String(g.url||"").replace(/\/+$/,"").toLowerCase()===$)||(n=[{publisherId:s.publisherId||"",source:s.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:s.url},...n])}const o=ae(e.perspectives),r=Ae(o,"\u89C0\u9EDE\u6574\u7406"),d=n.length?`<div class="related-report-list">${n.map($=>te($)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',l=Z(e),u=X(l),h=Ge(e.previous_edition),p=H(e.background,"story-paragraph"),v=ke(e.updates,e.background),y=H(e.notice,"notice-paragraph"),m=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"";return`
      <div class="story-expanded-body is-hydrating-in">
        ${u}
        ${h}
        ${p?`<div class="story-background">${p}</div>`:""}
        ${v}
        ${r}
        ${y?`<div class="notice-card"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${y}</div>`:""}
        ${m}
        <div class="sources-panel">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${n.length}\uFF09</span>
          ${d}
        </div>
      </div>
    `}function Je(){if(!f.storyList)return;const e=ye.map((o,r)=>`<span class="pipeline-step">${a(o)}</span>${r<ye.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),t=Re.map(o=>o.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${a(o.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${a(o.name)}</strong>
              <span class="about-item-sub">${a(o.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${a(o.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${a(o.name)}</strong>
            <span class="about-item-sub">${a(o.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),n=typeof ge=="function"?ge():[],s=n.length?n.map(o=>`
      <a class="about-item-card about-item-card--rss" href="${a(o.url)}" target="_blank" rel="noopener noreferrer" title="${a(`${o.name} \u2014 ${o.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${o.tag?N(o.tag,"badge"):""}
            <strong class="about-item-title">${a(o.name)}</strong>
          </div>
          <span class="about-item-url">${a(o.url)}</span>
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
    `,xe()}function Qe(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const h=i.editionDateYYMMDD||V();return{key:h,label:h,level:"day"}}const s=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}),o=Object.fromEntries(s.formatToParts(n).map(h=>[h.type,h.value])),r=Number(o.year),d=Number(o.month),l=Number(o.day),u=_e[new Date(Date.UTC(r,d-1,l)).getUTCDay()]||"";if(t==="year")return{key:`${r}`,label:`${r} \u5E74`,level:"year"};if(t==="month")return{key:`${r}-${d}`,label:`${r} \u5E74 ${String(d).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const h=Math.ceil((l+new Date(Date.UTC(r,d-1,1)).getUTCDay())/7);return{key:`${r}-${d}-W${h}`,label:`${r} \u5E74 ${String(d).padStart(2,"0")} \u6708 \u7B2C ${h} \u9031`,level:"week"}}return{key:`${r}-${d}-${l}`,label:`${r} \u5E74 ${String(d).padStart(2,"0")} \u6708 ${String(l).padStart(2,"0")} \u65E5\uFF08${u}\uFF09`,level:"day"}}function Xe(){if(!f.storyList)return;if(!i.feedsLoaded){f.storyList.innerHTML=ne(5);return}const e=pe();if(!e.length){f.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',f.zoomHint&&(f.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(m=>m.weight>=n):e,o=!1;if(!s.length){const m=Math.max(...e.map(c=>c.weight)),$=new Set([...e].sort((c,g)=>g.weight-c.weight).slice(0,Math.min(3,t)).filter(c=>c.weight>=m*.85).map(c=>c.id));s=e.filter(c=>$.has(c.id)),o=!0}if(f.zoomHint){const m=t-s.length;n===0?f.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:o?f.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:f.zoomHint.textContent=m>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const r=s.length,d=Math.max(36,Number(i.visibleTimelineCount)||36),l=s.slice(0,d),u=r>l.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,h=e[t-1],p=h?.timestamp?Y(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(h.timestamp)).replace(/-/g,"/")):Y(i.editionDateYYMMDD||V());let v="";const y=l.map(m=>{const $=Qe(m.timestamp,i.timelineZoom),c=$.key!==v?(v=$.key,`<div class="chronicle-stamp chronicle-stamp--${$.level}" role="heading" aria-level="3">${a($.label)}</div>`):"",g=[`chronicle-item--tier-${m.tier}`,m.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",m.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),b=[];m.inTopic&&b.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),m.isNewStage?b.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):m.updateCount>0&&b.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),m.outletCount>=3&&b.push(`<span class="chronicle-cue">${m.outletCount}\u6E90</span>`);const w=m.inTopic&&m.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${m.topicTitle}\uFF08\u6B0A\u91CD ${m.weight}\uFF09`:`${m.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${m.weight}\uFF09`;return`
          ${c}
          <div class="chronicle-item ${g}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${a(A(m.timestamp))}</span>
              ${N(m.category,"chronicle-cat-pill")}
              ${b.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${a(m.id)}" title="${a(w)}">${a(m.title)}</button>
          </div>
        `}).join("");f.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${y}
        ${u?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${a(p)}</div>
      </div>
    `,Q()}function et(e){const t=z(e);if(t.length)return t;const n=Array.isArray(e.recent_titles)?e.recent_titles.map(r=>String(r||"").trim()).filter(Boolean):[],s=Array.isArray(e.sources)?e.sources.map(r=>String(r||"").trim()).filter(Boolean):[],o=Array.isArray(e.publisher_ids)?e.publisher_ids.map(r=>String(r||"").trim()).filter(Boolean):[];return n.map((r,d)=>{const l=o[d]||s[d]||s[0]||"",u=typeof O=="function"?O(l,"",r):{id:"",displayName:l||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:u.id||o[d]||"",source:u.displayName||l||"\u5A92\u9AD4\u4F86\u6E90",title:r,url:"",publishedAt:""}})}function Ae(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${a(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),o=Array.isArray(n?.points)?n.points.map(u=>String(u||"").trim()).filter(Boolean):[],r=s&&typeof j=="function"?j(s):"tone-0",d=s?`<div class="topic-perspective-actor"><span class="soft-pill ${r}">${a(s)}</span></div>`:"",l=o.length?o.map(u=>`<p class="topic-para">${a(u)}</p>`).join(""):"";return!d&&!l?"":`
                <div class="topic-perspective-row">
                  ${d}
                  ${l?`<div class="topic-perspective-content">${l}</div>`:""}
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
              ${H(t,"topic-para")}
            </div>
          `).join("")}
        </div>
      </div>
    `}function nt(){if(!f.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){f.storyList.innerHTML=ne(4);return}const e=de();if(!e.length){const l=!ee();f.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${l?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const l=e.findIndex((u,h)=>String(u.id||`topic-${h}`)===i.expandedTopicId);l>=t&&(t=l+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,o=n.map((l,u)=>{const h=String(l.id||`topic-${u}`),p=Number(l.report_count??l.hit_count??1),v=i.expandedTopicId===h,y=A(l.updated_at||l.created_at),m=`<time class="story-time">${a(y)}</time><span class="story-gradient-tag">${p} \u5247</span>`,$=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(l,h,"\u8B70\u984C",m):"";return`
          <button
            type="button"
            class="poker-topic-card ${v?"is-selected":""}"
            data-toggle-topic="${a(h)}"
            aria-expanded="${v?"true":"false"}"
          >
            ${$}
          </button>
        `}).join(""),r=e.find((l,u)=>String(l.id||`topic-${u}`)===i.expandedTopicId);let d="";if(r){const l=Z(r),u=r.issue_title||r.title||"\u672A\u547D\u540D\u8B70\u984C",h=r.summary||r.context||r.latest_observation||"",p=Number(r.report_count??r.hit_count??1),v=je(r),y=et(r),m=v?.fp&&(i.detailCache.get(v.fp)||(i.articles||[]).find(L=>String(L?.fp||"")===v.fp))||null,$=r.perspectives??r.stances??r.viewpoints??null,c=De($),g=m?.perspectives?ae(m.perspectives):[],b=[],w=new Map;for(const L of[...c,...g]){const k=String(L?.actor||"").trim(),E=Array.isArray(L?.points)?L.points.map(I=>String(I||"").trim()).filter(Boolean):[];if(!(!k&&!E.length))if(k&&w.has(k)){const I=w.get(k);for(const U of E)I.points.includes(U)||I.points.push(U)}else{const I={actor:k,points:[...new Set(E)]};b.push(I),k&&w.set(k,I)}}const x=String(m?.background||"").trim(),S=x?H(x,"story-paragraph"):"",C=m?.updates?ke(m.updates,x):"",M=Array.isArray(r.reflection)?r.reflection:[],D=y.length?`<div class="related-report-list">${y.map(L=>te(L)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>';d=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${a(i.expandedTopicId)}">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${p} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time">${a(A(r.updated_at||r.created_at))}</time>
          </div>
          <h3 class="story-title topic-dossier-title">${a(u)}</h3>
          ${X(l)}
          ${h?`<div class="story-background">${H(h,"story-paragraph")}</div>`:""}
          ${We(v)}
          <div class="story-expanded-body topic-expanded-body">
            ${S?`<div class="topic-linked-edition-body"><h4 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h4><div class="story-background">${S}</div>${C}</div>`:""}
            ${Ae(b,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${tt(M)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${y.length}\uFF09</span>
              ${D}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${a(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return f.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${o}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${d}
    `,n}function st(e,t=[]){const n=[...Array.isArray(t)?t:[],...Fe(e)];if(!n.length)return"";const s=new Set,o=[];for(const d of n){const l=String(d.url||"").replace(/\/+$/,"").toLowerCase();l&&!s.has(l)&&(s.add(l),o.push(d))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${o.slice(0,4).map(d=>te({publisherId:d.publisherId||d.publisher_id||"",source:d.source||"\u76F8\u95DC\u5A92\u9AD4",title:d.title,url:d.url})).join("")}</div>`}function ne(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function it(e,t){const n=re(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",o=A(e.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${a(t)}">
        <button type="button" class="digest-row-trigger" data-list-open="${a(t)}">
          ${N(n,"digest-cat-pill")}
          <span class="digest-row-title">${a(s)}</span>
          ${o?`<time class="digest-row-time story-time">${a(o)}</time>`:""}
        </button>
      </div>
    `}function Se(e,t,{expanded:n=!1}={}){const s=typeof fe=="function"?fe(e?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${a(t)}"
        ${s?`data-share-file="${a(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${a(e?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function rt(e,t){const n=re(e),s=z(e).length,o=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",r=oe(e.background),d=A(e.published_at);return`
      <article class="list-two-line list-two-line--edition edition-preview-card" data-fp="${a(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${a(t)}">
          <div class="edition-card-meta">
            <span class="edition-kicker">\u591A\u6E90\u5F59\u6574</span>
            ${N(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${d?`<time class="edition-card-time story-time">${a(d)}</time>`:""}
          </div>
          <h3 class="edition-card-title">${a(o)}</h3>
          ${r?`<p class="edition-card-lead">${a(r)}</p>`:""}
        </button>
        <div class="edition-card-foot">
          ${Se(e,t,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${a(t)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </article>
    `}function se(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function ie(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>se(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&se(t)},{once:!0}),t.complete&&t.naturalWidth===0&&se(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Ce(e,t,n,s=""){return`
      <div class="story-footer story-footer--reading${s?" has-share":""}">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${a(t)}" ${t?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${a(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${a(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </div>
    `}function ot(e,t,n="",s=""){const o=R(e),r=window.TonerApp?.renderCoverSlotHtml,d=window.TonerApp?.renderExternalRelatedMediaHtml;if(o==="digest"){const w=e.background||e.digest||e.summary||"",x=le(e),S=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,C=typeof d=="function"?d(e):"",M=H(w,"story-paragraph"),D=X(Z(e)),L=A(e.published_at),k=`<time class="story-time">${a(L)}</time>`,E=typeof r=="function"?r(e,t,"\u9078\u8B80",k):"",I=[];S&&!S.isPrimarySource&&x&&F(x.url)&&I.push({publisherId:x.publisherId||"",source:x.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:x.url});const U=st(e,I),Ie=!C&&x&&F(x.url);return`
        <article class="story-card list-active-card is-hydrating-in" data-fp="${a(t)}">
          ${E}
          ${D}
          ${M?`<div class="story-lead">${M}</div>`:""}
          ${Ie||C||U?`
            <div class="story-footer story-footer--digest">
              ${Ie?Oe(x.url,x.publisher):""}
              ${C}
              ${U}
            </div>
          `:""}
          ${Ce(t,n,s)}
        </article>
      `}const l=i.detailLoadingFp===t&&!i.detailCache.has(t),u=i.detailCache.has(t)?i.detailCache.get(t):e,h=!!i.editionDetailExpanded,p=z(u).length,v=oe(u.background),y=A(u.published_at),m=`<time class="story-time">${a(y)}</time><span class="story-source-count">${p} \u5247\u4F86\u6E90</span>`,$=typeof r=="function"?r(u,t,"\u591A\u6E90\u5F59\u6574",m):"";let c="";l?c=`
        ${v?`<p class="story-lead">${a(v)}</p>`:""}
        ${Ve()}
      `:h?c=Ke(u):v&&(c=`<p class="story-lead">${a(v)}</p>`);const g=i.highlightedFp===t,b=Se(u,t,{expanded:!0});return`
      <article class="story-card list-active-card ${h&&!l?"is-expanded":""} ${g?"is-share-target":""} is-hydrating-in" data-fp="${a(t)}">
        ${$}
        ${c}
        ${Ce(t,n,s,b)}
      </article>
    `}function P(){if(!f.storyList)return;if(qe(),f.editionHeading&&(f.editionHeading.textContent=He[i.view]||"\u65B0\u805E"),f.editionDate&&(f.editionDate.textContent=i.editionDateYYMMDD?Y(i.editionDateYYMMDD):Y(V())),i.view==="about")return Je();if(i.view==="timeline")return Xe();if(i.view==="topics"){const p=nt()||[];ie(f.storyList),Q();const v=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof v=="function"&&p.length){const y=new Map;p.forEach((c,g)=>{y.set(String(c.id||`topic-${g}`),c)});const m=c=>{const g=c?.getAttribute("data-toggle-topic")||"",b=y.get(g);!b||c.dataset.coverRequested==="1"||(c.dataset.coverRequested="1",v(b,g).then(w=>{if(!w||Array.isArray(w)&&!w.length||i.view!=="topics")return;const x=c.querySelector(".story-gradient-cover");x&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(x,w,"",{isHero:!1})}))},$=[...f.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){B=new IntersectionObserver((c,g)=>{for(const b of c)b.isIntersecting&&(g.unobserve(b.target),m(b.target))},{rootMargin:"260px 0px",threshold:0});for(const c of $)B.observe(c)}else $.slice(0,8).forEach(m)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){f.storyList.innerHTML=ne(6);return}const e=ce();if(!e.length){const p=!ee();f.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${p?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const p=e.findIndex((v,y)=>String(v.fp||`item-${y}`)===t);p>=n&&(n=p+6,i.visibleStoryCount=n)}const s=e.slice(0,n),o=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,r=[];let d=[];const l=()=>{d.length&&(r.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${d.join("")}</div>`),d=[])},u=new Map;s.forEach((p,v)=>{const y=String(p.fp||`item-${v}`);if(u.set(y,p),i.activeItemFp===y){l();const m=v>0?e[v-1]:null,$=v<e.length-1?e[v+1]:null,c=m?String(m.fp||`item-${v-1}`):"",g=$?String($.fp||`item-${v+1}`):"";r.push(ot(p,y,c,g));return}R(p)==="edition"?(l(),r.push(rt(p,y))):d.push(it(p,y))}),l(),o&&r.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>'),f.storyList.innerHTML=r.join(""),ie(f.storyList),Q();const h=[...f.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&h.length){B=new IntersectionObserver((v,y)=>{for(const m of v){if(!m.isIntersecting)continue;y.unobserve(m.target);const $=m.target.getAttribute("data-fp")||"",c=u.get($);c&&(R(c)==="edition"?be(c,$):$e(c,$))}},{rootMargin:"160px 0px",threshold:0});let p=0;for(const v of h){const y=v.getAttribute("data-fp")||"";y&&(v.classList.contains("edition-preview-card")?K.has(y)||B.observe(v):p<16&&!J.has(y)&&(p+=1,B.observe(v)))}}if(t){const p=e.findIndex((g,b)=>String(g.fp||`item-${b}`)===t),v=p>=0?e[p]:null,y=v&&i.detailCache.has(t)?i.detailCache.get(t):v,m=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;y&&typeof m=="function"&&m(y,t).then(g=>{if(!g||Array.isArray(g)&&!g.length||i.activeItemFp!==t)return;const w=f.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");w&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(w,g,"",{isHero:!0})});const $=p>0?e[p-1]:null,c=p>=0&&p<e.length-1?e[p+1]:null;for(const[g,b]of[[c,p+1],[$,p-1]]){if(!g)continue;const w=String(g.fp||`item-${b}`);R(g)==="edition"?be(g,w):$e(g,w)}}}function at(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function G(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function Te(){const e=f.introEmergencyBlock,t=f.introEmergencyList,n=f.introEmergencyMeta,s=f.introEmergencyToggle,o=f.introEmergencyControls,r=f.introEmergencyCats,d=f.introEmergencyExpiredToggle;if(!e||!t)return;if(e.hidden=!1,!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),G(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),o&&(o.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const l=i.introEmergencyError;if(l){e.classList.remove("is-collapsed","is-clickable"),G(e);const c=l.timestamp?A(l.timestamp):"";n&&(n.textContent=c?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${c}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),o&&(o.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${a(l.message||"NCDR CSV \u8B80\u53D6\u5931\u6557\u3002")}</p>
          <pre class="intro-emergency-error-detail">${a(`[ERROR LOG] ${l.timestamp||""}
URL: ${l.url||""}
Detail: ${l.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const u=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],h=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],p=u.filter(c=>c.isExpired).length;if(!i.introEmergencyExpanded){const c=u.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",c),c?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):G(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),o&&(o.hidden=!0),!h.length){n&&(n.textContent=p>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${p} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const g=h.length,w=((Number(i.introEmergencyTickerIdx)||0)%g+g)%g;i.introEmergencyTickerIdx=w;const x=h[w],S=x.summary||x.title||"";n&&(n.textContent=g>1?`\u751F\u6548\u4E2D ${g} \u5247 \xB7 ${w+1}/${g} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${g>1?"is-flipping":""}" data-ticker-index="${w}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${a(x.category)}</span>
            <p class="intro-emergency-ticker-summary">${a(S)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),G(e);const v=i.introEmergencyShowExpired?u:h,y=[];for(const c of v){const g=String(c?.category||"").trim();g&&!y.includes(g)&&y.push(g)}i.introEmergencyCategory!=="all"&&!y.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const m=typeof ue=="function"?ue():h,$=i.introEmergencyUpdatedAt?A(i.introEmergencyUpdatedAt):"";if(n){const c=h.length?`NCDR \u751F\u6548\u4E2D ${h.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=$?`${c} \xB7 \u66F4\u65B0 ${$}`:c}if(o){const c=u.length>0;if(o.hidden=!c,c){if(r){const g=[{value:"all",label:`\u5168\u90E8\uFF08${v.length}\uFF09`},...y.map(b=>({value:b,label:`${b}\uFF08${v.filter(w=>w.category===b).length}\uFF09`}))];r.innerHTML=g.map(b=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${a(b.value)}" aria-pressed="${i.introEmergencyCategory===b.value?"true":"false"}">${a(b.label)}</button>`).join("")}d&&(d.hidden=p===0,d.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),d.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${p}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!m.length){const c=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let g="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";c&&v.length>0?g="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&p>0&&(g=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${p} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${a(g)}</div>`;return}t.innerHTML=m.map(c=>{const g=c.updatedAt?`\u66F4\u65B0 ${A(c.updatedAt)}`:"",b=[c.author||c.source,g].filter(Boolean),w=c.effectiveStr||c.effective||"",x=c.expiresStr||c.expires||"",S=w&&x?`${w} \uFF5E ${x}`:w?`${w} \u8D77`:x?`\u81F3 ${x}`:"",C=c.cap_url||c.url||"",M=C&&F(C)?`<a class="intro-emergency-link" href="${a(C)}" target="_blank" rel="noopener noreferrer">\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197</a>`:"";return`
          <article class="intro-emergency-item ${c.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${a(c.category)}</span>
              ${c.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${a(b.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${a(c.title)}</h3>
            ${S?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${a(S)}</p>`:""}
            ${c.summary?`<p class="intro-emergency-summary">${a(c.summary)}</p>`:""}
            ${M}
          </article>
        `}).join("")}function Me(){const e=f.introWeatherGrid,t=f.introWeatherMeta,n=f.introWeatherNote;if(!e)return;const s=i.introWeather;if(!s||!Array.isArray(s.days)||!s.days.length){if(t&&(t.textContent="Open-Meteo \xB7 \u5168\u81FA\u7D9C\u5408"),n&&(n.hidden=!0,n.textContent=""),!i.introWeatherLoaded){e.innerHTML=Array.from({length:7},(o,r)=>`
          <div class="intro-weather-day is-skeleton ${r===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}e.innerHTML='<div class="intro-weather-empty">\u66AB\u6642\u7121\u6CD5\u53D6\u5F97\u5168\u81FA\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002</div>';return}t&&(t.textContent=`${s.regionLabel||"\u5168\u81FA\u7D9C\u5408"} \xB7 ${s.source||"Open-Meteo"}`),n&&(s.summaryNote?(n.hidden=!1,n.textContent=s.summaryNote):(n.hidden=!0,n.textContent="")),e.innerHTML=s.days.slice(0,7).map(o=>{const r=Number.isFinite(Number(o.tempLow))&&Number.isFinite(Number(o.tempHigh))?`${o.tempLow}\xB0\u2013${o.tempHigh}\xB0`:"\u2014",d=Number.isFinite(Number(o.popMax))?`\u964D\u96E8 ${o.popMax}%`:"";return`
          <div class="intro-weather-day ${o.isToday?"is-today":""}">
            <span class="intro-weather-wd">${a(o.weekday||"")}</span>
            <span class="intro-weather-date">${a(o.dateLabel||o.date||"")}</span>
            ${at(o.icon)}
            <span class="intro-weather-cond">${a(o.condition||"")}</span>
            <span class="intro-weather-temp">${a(r)}</span>
            ${d?`<span class="intro-weather-pop">${a(d)}</span>`:""}
          </div>
        `}).join("")}function Ee(){const e=f.introSummaryBody,t=f.introSummaryMeta,n=f.introSummaryToggle,s=f.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const o=i.introSummary;if(!o){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const p=o.updated_at?` \xB7 ${A(o.updated_at)}`:"";t.textContent=`${o.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${p}`}const r=Array.isArray(o.highlights)?o.highlights:[],d=Array.isArray(o.full_sections)?o.full_sections:[],l=d.length>0;s&&(s.hidden=!l),n&&(n.hidden=!l,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const u=r.length?`<ul class="intro-summary-highlights">${r.slice(0,3).map(p=>`
          <li class="intro-summary-highlight-item">
            ${N(p.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${a(p.text||p.summary||"")}</span>
          </li>`).join("")}</ul>`:"",h=l?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${d.map(p=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${N(p.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${a(p.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${a(p.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${a(o.lead_summary||"")}</p>
      ${u}
      ${h}
    `}function Le(){const e=f.introFocusList,t=f.introFocusMeta;if(!e)return;const n=typeof me=="function"?me(4):[];if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),!n.length){if(!i.feedsLoaded){e.innerHTML=Array.from({length:4},()=>`
          <div class="intro-focus-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
            <div class="intro-focus-skeleton-lines">
              <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
              <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
            </div>
          </div>
        `).join("");return}e.innerHTML='<div class="intro-focus-empty">\u76EE\u524D\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const s=window.TonerApp?.renderGradientCoverCardHtml,o=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(r=>{const d=r.sourceItem||r,l=r.publishedAt?A(r.publishedAt):"",u=[];l&&u.push(`<time class="story-time">${a(l)}</time>`),r.outletCount>0&&u.push(`<span class="story-gradient-tag">${r.outletCount} \u5247</span>`);const h=u.join(""),p=typeof s=="function"?s(d,r.fp,r.category||"\u7126\u9EDE",h):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${a(r.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${a(r.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${h}</div>
                </div>
                <div class="story-gradient-cover-title">${a(r.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${a(r.fp)}">
            ${p}
          </button>
        `}).join(""),ie(e),q&&(q.disconnect(),q=null),typeof o=="function"){const r=new Map;n.forEach(u=>{const h=String(u.fp||"").trim();h&&r.set(h,u)});const d=u=>{const h=u?.getAttribute("data-intro-focus-fp")||"",p=r.get(h);if(!p||u.dataset.coverRequested==="1")return;u.dataset.coverRequested="1";const v=p.sourceItem||p;o(v,h).then(y=>{if(!y||Array.isArray(y)&&!y.length)return;const m=u.querySelector(".story-gradient-cover");m&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(m,y,"",{isHero:!1})})},l=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&l.length){q=new IntersectionObserver((u,h)=>{for(const p of u)p.isIntersecting&&(h.unobserve(p.target),d(p.target))},{rootMargin:"280px 0px",threshold:0});for(const u of l)q.observe(u)}else l.forEach(d)}}function lt(){Te(),Me(),Ee(),Le(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:Ye,syncNavUI:ze,updateTabIndicator:we,renderDashboard:xe,renderStories:P,renderIntroDashboard:lt,renderIntroEmergencyBlock:Te,renderIntroWeatherBlock:Me,renderIntroSummaryBlock:Ee,renderIntroFocusBlock:Le})})();
