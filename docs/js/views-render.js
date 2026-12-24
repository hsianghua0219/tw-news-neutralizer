(()=>{const{VIEW_LABELS:jt,WEEKDAY_LABELS:Rt,state:i,els:m,isCategoryEnabled:qt,saveStoredPrefs:zt,escapeHtml:a,formatParagraphsHtml:H,isSafeHttpUrl:j,getCategory:ut,getSoftToneClass:R,getTags:et,getContentType:q,buildShortLead:Y,formatTime:T,formatFullEditionDate:G,getTaipeiTodayYYMMDD:nt,getResetAnchorInfo:Ot,normalizeSources:Z,normalizeStructuredPerspectives:mt,parseTopicPerspectives:Ut,getDigestLink:gt,getRelatedNewsLinks:Wt,findGeneratedEdition:Yt,getFilteredArticles:ft,getLongTermTopics:ht,getTimelineNodes:yt,getFilteredEmergencyAlerts:bt,getIntroFocusItems:vt,normalizeSafeArticleFile:$t,getSiteConfig:z,getSiteBrand:V,getSiteTimezone:J,getCoreRssPublishers:wt,resolvePublisherInfo:K,resolvePublisherDisplayName:kt}=window.TonerApp,St=1024,Gt=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],Zt=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let L=null,B=null,N=null,U=null;const st=new Set,it=new Set;function Vt(){B&&(B.disconnect(),B=null),N&&(N.disconnect(),N=null)}function rt(){const t=document.getElementById("story-scroll-sentinel");!t||typeof IntersectionObserver!="function"||(B=new IntersectionObserver(e=>{e.some(n=>n.isIntersecting)&&(B&&(B.disconnect(),B=null),Jt())},{rootMargin:"420px 0px",threshold:0}),B.observe(t))}function Jt(){if(i.view==="live"){const t=ft(),e=Math.max(18,Number(i.visibleStoryCount)||18);if(t.length>e){i.visibleStoryCount=e+18,F();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(e+18,Number(i.visibleStoryCount)||18),F())});return}if(i.view==="topics"){const t=ht(),e=Math.max(16,Number(i.visibleTopicCount)||16);t.length>e&&(i.visibleTopicCount=e+16,F());return}if(i.view==="timeline"){const t=Math.max(36,Number(i.visibleTimelineCount)||36),e=yt(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?e.filter(l=>l.weight>=n).length:e.length)>t){i.visibleTimelineCount=t+36,F();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(l=>{l>0&&(i.visibleTimelineCount=Math.max(t+36,Number(i.visibleTimelineCount)||36),F())})}}function At(t,e){if(!t||!e||st.has(e)||typeof window.TonerApp?.preloadCoverForItem!="function")return;st.add(e);const n=()=>{window.TonerApp.preloadCoverForItem(t,e,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function xt(t,e){if(!t||!e||it.has(e))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;it.add(e);const s=()=>{n(t,e)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function D(t,e=""){const n=String(t||"").trim();return n?`<span class="${["soft-pill",typeof R=="function"?R(n):"tone-0",e].filter(Boolean).join(" ")}">${a(n)}</span>`:""}function ot(t){return t.length?`<div class="tag-row">${t.map(e=>D(`#${e}`,"tag-chip")).join("")}</div>`:""}function Ct(t){const e=!!(t&&typeof t=="object"&&t.immediate);if(!m.navInner)return;L||(L=m.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),L.className="pub-tab-indicator",L.setAttribute("aria-hidden","true"),L.parentElement||m.navInner.appendChild(L));const n=m.viewButtons.find(o=>o.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),l=Math.max(16,Math.round(n.offsetWidth-20));if(e){L.classList.add("is-repositioning"),L.style.setProperty("--indicator-w",`${l}px`),L.style.setProperty("--indicator-x",`${s}px`),L.offsetWidth,L.classList.remove("is-repositioning");return}L.style.setProperty("--indicator-w",`${l}px`),L.style.setProperty("--indicator-x",`${s}px`)}function Kt(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const t=document.getElementById("theme-color-meta");t&&t.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const e of m.prefButtons){const n=e.getAttribute("data-pref"),s=e.getAttribute("data-value"),l=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;e.setAttribute("aria-pressed",l?"true":"false")}zt({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&F()}function at(){const t=i.defaultCategoryList||[];return t.length?t.every(e=>i.activeCategories.has(e)):!0}function Qt(){const t=i.view==="about",e=at();for(const n of m.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");m.catAllButton&&(m.catAllButton.setAttribute("aria-pressed",e?"true":"false"),m.catAllButton.classList.toggle("is-active",e));for(const n of m.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),l=!e&&qt(s);n.setAttribute("aria-pressed",l?"true":"false"),n.classList.toggle("is-active",l)}m.categoryBar&&(m.categoryBar.hidden=t),m.controlsWrap&&(m.controlsWrap.hidden=t),m.zoomBar&&(m.zoomBar.hidden=i.view!=="timeline");for(const n of m.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Ct)}function Xt(t,e){if(!j(t))return"";const s=`\u8A2A\u554F${(typeof kt=="function"?kt(e,{fallbackUrl:t,fallback:"\u539F\u7AD9"}):String(e||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${a(t)}" target="_blank" rel="noopener noreferrer">${a(s)}</a>`}function lt(t){const e=j(t.url)?t.url:"",n=typeof K=="function"?K({publisher_id:t.publisherId||t.publisher_id,canonical_publisher:t.canonical_publisher,source:t.source,publisher:t.publisher,title:t.title,url:t.url},t.url||"",t.title||""):null,s=String(n?.displayName||t.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",l=String(t.title||e||"\u67E5\u770B\u5831\u5C0E").trim(),o=n?.id||t.publisherId||s,r=`
      <span class="related-report-pub soft-pill ${typeof R=="function"?R(o):"tone-0"}" title="${a(s)}">${a(s)}</span>
      <span class="related-report-title">${a(l)}</span>
    `;return e?`
        <a class="related-report-item" href="${a(e)}" target="_blank" rel="noopener noreferrer" title="${a(`${s}\uFF1A${l}`)}">
          ${r}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${a(`${s}\uFF1A${l}`)}">
        ${r}
      </div>
    `}function te(t){return!t||!t.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${a(t.fp)}" data-open-edition-fp="${a(t.fp)}" title="${a(t.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${a(t.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function ee(t){if(!t||typeof t!="object")return"";const e=String(t.fp||"").trim();if(!e)return"";const n=(i.articles||[]).find(p=>String(p?.fp||"").trim()===e)||null,s=String(t.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),l=String(t.article_file||n?.article_file||"").trim(),o=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(l)&&!l.includes("..")?l:"",d=t.published_at?T(t.published_at):"",r=d?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${d}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${a(e)}" data-open-edition-fp="${a(e)}"${o?` data-open-edition-file="${a(o)}"`:""} title="${a(s)}">
          <span class="topic-edition-badge">${a(r)}</span>
          <span class="topic-edition-title">${a(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Tt(t,e){if(!Array.isArray(t)||!t.length)return"";const n=String(e||""),s=t.filter(o=>{if(!o||typeof o!="object")return!1;const d=String(o.note||o.update_note||"").trim();return d?!n.includes(d):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(o=>{const d=String(o.note||o.update_note||"").trim(),r=o.updated_at?T(o.updated_at):"",p=r?`\u5F8C\u7E8C\u9032\u5C55\u30FB${r}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${a(p)}</span></div>
            <div class="topic-perspective-content">${H(d,"topic-para")||`<p class="topic-para">${a(d)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}function W(t){const e=Number(t);return!Number.isFinite(e)||e<0?"\u2014":e>=1024?`${(e/1024).toFixed(2)} GB`:`${e.toFixed(1)} MB`}function ne(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Mt(){const t=document.getElementById("metric-articles"),e=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),l=document.getElementById("metric-monthly-tokens"),o=document.getElementById("metric-monthly-note"),d=ne();if(!t&&!d)return;const r=i.systemStatus,p=Ot(Date.now(),r?.daily_reset_hour??r?.quota_reset_hour??0);if(t)if(!r)t.textContent="\u2014",e&&(e.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${p.resetLabel}`),l&&(l.textContent="0 tokens"),o&&(o.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${p.resetLabel}`);else{const u=r.latest_edition||{},c=Number.isFinite(Number(r.edition_total_count))?Number(r.edition_total_count):(i.articles||[]).filter(k=>k&&q(k)==="edition").length,g=Date.now()-864e5;let f=0,w=0;for(const k of i.articles||[]){if(!k)continue;const C=new Date(k.published_at||"").getTime();(!Number.isFinite(C)||C>=g)&&(q(k)==="edition"?f+=1:w+=1)}const h=Array.isArray(r.recent_editions)?r.recent_editions:[],$=k=>String(k?.cycle_date||k?.date||"").trim(),b=$(r.latest_edition),y=h.filter(k=>k&&$(k)===p.cycleYYMMDD),v=y.reduce((k,C)=>k+Number(C.total_tokens||0),0),S=r.daily_usage&&typeof r.daily_usage=="object"?r.daily_usage[p.cycleYYMMDD]:void 0,x=S!==void 0&&Number.isFinite(Number(S))?Math.max(Number(S),v):y.length?v:b&&b!==p.cycleYYMMDD?0:Number(r.total_usage?.total_tokens||0),A=h.filter(k=>k&&$(k).startsWith(`${p.cycleYM}/`)),M=A.reduce((k,C)=>k+Number(C.total_tokens||0),0),E=r.monthly_usage&&typeof r.monthly_usage=="object"?r.monthly_usage[p.cycleYM]:void 0,I=E!==void 0&&Number.isFinite(Number(E))?Math.max(Number(E),M):A.length?M:b&&!b.startsWith(`${p.cycleYM}/`)?0:Number(r.total_usage?.total_tokens||0);if(t.textContent=`${c} \u7BC7`,e&&(e.textContent=`${f} / ${w}`),n&&(n.textContent=`${Number(x||0).toLocaleString()} tokens`),s){const k=r.updated_at||u.generated_at;s.textContent=k?`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09\xB7 ${T(k)}`:`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09`}l&&(l.textContent=`${Number(I||0).toLocaleString()} tokens`),o&&(o.textContent=`\u672C\u6708\u7528\u91CF\uFF08${p.cycleYM} \xB7 ${p.resetLabel}\uFF09`)}if(d){const u=r?.storage||{},g=String(u.mode||"").trim().toLowerCase()==="local_json",f=i.githubMeta,w=Number(u.quota_mb??u.total_mb??r?.repo_quota_mb??St),h=Number.isFinite(w)&&w>0?w:St,$=f&&typeof f.usedMb=="number"&&Number.isFinite(f.usedMb)?f.usedMb:Number(u.used_mb??r?.repo_used_mb??NaN);if(Number.isFinite($)&&$>=0){const M=Math.min(h,$),E=Math.max(0,h-M),I=Math.min(100,Math.max(0,M/h*100));d.sourceEl.textContent=f?.fullName?`GitHub \xB7 ${f.fullName}`:g?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",d.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${W(M)}\uFF08${I.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${W(E)}\uFF08\u57FA\u6E96 ${W(h)}\uFF09`,d.fillEl.style.width=`${I.toFixed(1)}%`,d.trackEl.setAttribute("aria-valuenow",I.toFixed(1))}else d.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:g?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",d.figuresEl.textContent=g?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${W(h)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${W(h)}\uFF09`,d.fillEl.style.width="0%",d.trackEl.setAttribute("aria-valuenow","0");const b=r?.updated_at||r?.latest_edition?.generated_at||f?.pushedAt||f?.updatedAt,y=b?T(b):"\u2014",v=r?.last_github_sync_at||f?.pushedAt||"",S=v?T(v):"\u5F85\u6BCF\u65E5\u540C\u6B65",x=String(u.retention_policy||r?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),A=String(r?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();g||!i.githubRepo&&!f&&!r?.last_github_sync_at?d.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${y} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${x}`:d.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${y} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${S} \xB7 \u4FDD\u7559\uFF1A${x} \xB7 \u914D\u984D\uFF1A${A}`}}function ve(t,e){const n=a(t?.label||e),s=Array.isArray(t?.points)?t.points.map(o=>String(o||"").trim()).filter(Boolean):[],l=s.length?`<ul>${s.map(o=>`<li>${H(o,"side-point-para")||a(o)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${l}</div>`}function se(){return`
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
    `}function ie(t){const e=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null;let n=Z(t);const s=gt(t);if(e&&!e.isPrimarySource&&s&&j(s.url)){const h=s.url.replace(/\/+$/,"").toLowerCase();n.some(b=>String(b.url||"").replace(/\/+$/,"").toLowerCase()===h)||(n=[{publisherId:s.publisherId||"",source:s.publisher||"\u4E3B\u8981\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:s.url},...n])}const l=mt(t.perspectives),o=Et(l,"\u89C0\u9EDE\u6574\u7406"),d=n.length?`<div class="related-report-list">${n.map(h=>lt(h)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',r=et(t),p=ot(r),u=ee(t.previous_edition),c=H(t.background,"story-paragraph"),g=Tt(t.updates,t.background),f=H(t.notice,"notice-paragraph"),w=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(t):"";return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${p}
        ${u}
        ${c?`<div class="story-background">${c}</div>`:""}
        ${g}
        ${o}
        ${f?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${f}</aside>`:""}
        ${w}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${n.length}\uFF09</span>
          ${d}
        </section>
      </div>
    `}function re(){if(!m.storyList)return;const t=typeof V=="function"?V():i.siteConfig?.brand||{},e=Array.isArray(t.pipeline_steps)&&t.pipeline_steps.length?t.pipeline_steps:Gt,n=Array.isArray(t.credits)&&t.credits.length?t.credits:Zt,s=e.map((r,p)=>`<span class="pipeline-step">${a(r)}</span>${p<e.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),l=n.map(r=>r.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${a(r.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${a(r.name)}</strong>
              <span class="about-item-sub">${a(r.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${a(r.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${a(r.name)}</strong>
            <span class="about-item-sub">${a(r.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),o=typeof wt=="function"?wt():[],d=o.length?o.map(r=>`
      <a class="about-item-card about-item-card--rss" href="${a(r.url)}" target="_blank" rel="noopener noreferrer" title="${a(`${r.name} \u2014 ${r.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${r.tag?D(r.tag,"badge"):""}
            <strong class="about-item-title">${a(r.name)}</strong>
          </div>
          <span class="about-item-url">${a(r.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';m.storyList.innerHTML=`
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
          <div class="pipeline-flow" role="list" aria-label="\u6280\u8853\u6D41\u7A0B">${s}</div>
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
          <div class="about-cards-list">${l}</div>
        </section>

        <section id="about-media-rss-section" class="panel-card about-section">
          <h3 class="panel-title">\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE</h3>
          <div class="about-cards-list">${d}</div>
        </section>
      </div>
    `,Mt()}function oe(t,e){const n=new Date(t||"");if(Number.isNaN(n.getTime())){const c=i.editionDateYYMMDD||nt();return{key:c,label:c,level:"day"}}const s=typeof J=="function"?J():"Asia/Taipei",l=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),o=Object.fromEntries(l.formatToParts(n).map(c=>[c.type,c.value])),d=Number(o.year),r=Number(o.month),p=Number(o.day),u=Rt[new Date(Date.UTC(d,r-1,p)).getUTCDay()]||"";if(e==="year")return{key:`${d}`,label:`${d} \u5E74`,level:"year"};if(e==="month")return{key:`${d}-${r}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708`,level:"month"};if(e==="week"){const c=Math.ceil((p+new Date(Date.UTC(d,r-1,1)).getUTCDay())/7);return{key:`${d}-${r}-W${c}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708 \u7B2C ${c} \u9031`,level:"week"}}return{key:`${d}-${r}-${p}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708 ${String(p).padStart(2,"0")} \u65E5\uFF08${u}\uFF09`,level:"day"}}function ae(){if(!m.storyList)return;if(!i.feedsLoaded){m.storyList.innerHTML=ct(5);return}const t=yt();if(!t.length){m.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',m.zoomHint&&(m.zoomHint.textContent="");return}const e=t.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?t.filter(h=>h.weight>=n):t,l=!1;if(!s.length){const h=Math.max(...t.map(b=>b.weight)),$=new Set([...t].sort((b,y)=>y.weight-b.weight).slice(0,Math.min(3,e)).filter(b=>b.weight>=h*.85).map(b=>b.id));s=t.filter(b=>$.has(b.id)),l=!0}if(m.zoomHint){const h=e-s.length;n===0?m.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:l?m.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${e} \u500B\u7BC0\u9EDE`:m.zoomHint.textContent=h>0?`\u986F\u793A ${s.length} / ${e} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const o=s.length,d=Math.max(36,Number(i.visibleTimelineCount)||36),r=s.slice(0,d),p=o>r.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,u=t[e-1],c=typeof J=="function"?J():"Asia/Taipei",g=u?.timestamp?G(new Intl.DateTimeFormat("en-CA",{timeZone:c,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(u.timestamp)).replace(/-/g,"/")):G(i.editionDateYYMMDD||nt());let f="";const w=r.map(h=>{const $=oe(h.timestamp,i.timelineZoom),b=$.key!==f?(f=$.key,`<div class="chronicle-stamp chronicle-stamp--${$.level}" role="heading" aria-level="3">${a($.label)}</div>`):"",y=[`chronicle-item--tier-${h.tier}`,h.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",h.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),v=[];h.inTopic&&v.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),h.isNewStage?v.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):h.updateCount>0&&v.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),h.outletCount>=3&&v.push(`<span class="chronicle-cue">${h.outletCount}\u6E90</span>`);const S=h.inTopic&&h.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${h.topicTitle}\uFF08\u6B0A\u91CD ${h.weight}\uFF09`:`${h.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${h.weight}\uFF09`;return`
          ${b}
          <div class="chronicle-item ${y}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${a(T(h.timestamp))}</span>
              ${D(h.category,"chronicle-cat-pill")}
              ${v.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${a(h.id)}" title="${a(S)}">${a(h.title)}</button>
          </div>
        `}).join("");m.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${w}
        ${p?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${a(g)}</div>
      </div>
    `,rt()}function le(t){const e=Z(t);if(e.length)return e;const n=Array.isArray(t.recent_titles)?t.recent_titles.map(o=>String(o||"").trim()).filter(Boolean):[],s=Array.isArray(t.sources)?t.sources.map(o=>String(o||"").trim()).filter(Boolean):[],l=Array.isArray(t.publisher_ids)?t.publisher_ids.map(o=>String(o||"").trim()).filter(Boolean):[];return n.map((o,d)=>{const r=l[d]||s[d]||s[0]||"",p=typeof K=="function"?K(r,"",o):{id:"",displayName:r||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:p.id||l[d]||"",source:p.displayName||r||"\u5A92\u9AD4\u4F86\u6E90",title:o,url:"",publishedAt:""}})}function Et(t,e="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${a(e)}</h4>
        <div class="topic-perspectives-list">
          ${t.map(n=>{const s=String(n?.actor||"").trim(),l=Array.isArray(n?.points)?n.points.map(p=>String(p||"").trim()).filter(Boolean):[],o=s&&typeof R=="function"?R(s):"tone-0",d=s?`<div class="topic-perspective-actor"><span class="soft-pill ${o}">${a(s)}</span></div>`:"",r=l.length?l.map(p=>`<p class="topic-para">${a(p)}</p>`).join(""):"";return!d&&!r?"":`
                <div class="topic-perspective-row">
                  ${d}
                  ${r?`<div class="topic-perspective-content">${r}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function ce(t){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${t.map(e=>`
            <div class="topic-reflection-item">
              ${H(e,"topic-para")}
            </div>
          `).join("")}
        </div>
      </div>
    `}function de(){if(!m.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){m.storyList.innerHTML=ct(4);return}const t=ht();if(!t.length){const r=!at();m.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${r?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let e=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const r=t.findIndex((p,u)=>String(p.id||`topic-${u}`)===i.expandedTopicId);r>=e&&(e=r+4,i.visibleTopicCount=e)}const n=t.slice(0,e),s=t.length>n.length,l=n.map((r,p)=>{const u=String(r.id||`topic-${p}`),c=Number(r.report_count??r.hit_count??1),g=i.expandedTopicId===u,f=T(r.updated_at||r.created_at),w=`<time class="story-time">${a(f)}</time><span class="story-gradient-tag">${c} \u5247</span>`,h=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(r,u,"\u8B70\u984C",w):"";return`
          <button
            type="button"
            class="poker-topic-card ${g?"is-selected":""}"
            data-toggle-topic="${a(u)}"
            aria-expanded="${g?"true":"false"}"
          >
            ${h}
          </button>
        `}).join(""),o=t.find((r,p)=>String(r.id||`topic-${p}`)===i.expandedTopicId);let d="";if(o){const r=et(o),p=o.issue_title||o.title||"\u672A\u547D\u540D\u8B70\u984C",u=o.summary||o.context||o.latest_observation||"",c=Number(o.report_count??o.hit_count??1),g=Yt(o),f=le(o),w=g?.fp&&(i.detailCache.get(g.fp)||(i.articles||[]).find(k=>String(k?.fp||"")===g.fp))||null,h=o.perspectives??o.stances??o.viewpoints??null,$=Ut(h),b=w?.perspectives?mt(w.perspectives):[],y=[],v=new Map;for(const k of[...$,...b]){const C=String(k?.actor||"").trim(),O=Array.isArray(k?.points)?k.points.map(_=>String(_||"").trim()).filter(Boolean):[];if(!(!C&&!O.length))if(C&&v.has(C)){const _=v.get(C);for(const tt of O)_.points.includes(tt)||_.points.push(tt)}else{const _={actor:C,points:[...new Set(O)]};y.push(_),C&&v.set(C,_)}}const S=String(w?.background||"").trim(),x=S?H(S,"story-paragraph"):"",A=w?.updates?Tt(w.updates,S):"",M=Array.isArray(o.reflection)?o.reflection:[],E=f.length?`<div class="related-report-list">${f.map(k=>lt(k)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',I=Q(o.updated_at||o.created_at);d=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${a(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${c} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${I?` datetime="${a(I)}"`:""} itemprop="datePublished">${a(T(o.updated_at||o.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${a(p)}</h1>
          ${ot(r)}
          ${u?`<div class="story-background" itemprop="articleBody">${H(u,"story-paragraph")}</div>`:""}
          ${te(g)}
          <div class="story-expanded-body topic-expanded-body">
            ${x?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${x}</div>${A}</section>`:""}
            ${Et(y,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${ce(M)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${f.length}\uFF09</span>
              ${E}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${a(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return m.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${l}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${d}
    `,n}function pe(t,e=[]){const n=[...Array.isArray(e)?e:[],...Wt(t)];if(!n.length)return"";const s=new Set,l=[];for(const d of n){const r=String(d.url||"").replace(/\/+$/,"").toLowerCase();r&&!s.has(r)&&(s.add(r),l.push(d))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${l.slice(0,4).map(d=>lt({publisherId:d.publisherId||d.publisher_id||"",source:d.source||"\u76F8\u95DC\u5A92\u9AD4",title:d.title,url:d.url})).join("")}</div>`}function ct(t=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:t},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function ue(t,e){const n=ut(t),s=t.title||"\u672A\u547D\u540D\u9078\u8B80",l=T(t.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${a(e)}">
        <button type="button" class="digest-row-trigger" data-list-open="${a(e)}">
          ${D(n,"digest-cat-pill")}
          <span class="digest-row-title">${a(s)}</span>
          ${l?`<time class="digest-row-time story-time">${a(l)}</time>`:""}
        </button>
      </div>
    `}function Lt(t,e,{expanded:n=!1}={}){const s=typeof $t=="function"?$t(t?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${a(e)}"
        ${s?`data-share-file="${a(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${a(t?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function Q(t){const e=String(t||"").trim();if(!e)return"";const n=new Date(e);return Number.isNaN(n.getTime())?"":n.toISOString()}function me(t,e){const n=ut(t),s=Z(t).length,l=t.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",o=Y(t.background),d=T(t.published_at),r=Q(t.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${a(e)}">
        <button type="button" class="edition-card-trigger" data-list-open="${a(e)}">
          <div class="edition-card-meta">
            <span class="edition-kicker">\u591A\u6E90\u5F59\u6574</span>
            ${D(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${d?`<time class="edition-card-time story-time"${r?` datetime="${a(r)}"`:""}>${a(d)}</time>`:""}
          </div>
          <span class="edition-card-title">${a(l)}</span>
          ${o?`<span class="edition-card-lead">${a(o)}</span>`:""}
        </button>
        <div class="edition-card-foot">
          ${Lt(t,e,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${a(e)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </div>
    `}function dt(t){if(!t)return;const e=t.closest("[data-external-media-card]");if(t.hidden=!0,e){e.classList.add("is-fallback-card");const n=e.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=e.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function pt(t){if(t){for(const e of t.querySelectorAll("img[data-external-media-img]"))e.addEventListener("error",()=>dt(e),{once:!0}),e.addEventListener("load",()=>{(e.naturalWidth<=1||e.naturalHeight<=1)&&dt(e)},{once:!0}),e.complete&&e.naturalWidth===0&&dt(e);for(const e of t.querySelectorAll("img[data-cover-fp]"))e.addEventListener("error",()=>{e.hidden=!0;const s=e.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const e of t.querySelectorAll("img[data-cover-bg-fp]"))e.addEventListener("error",()=>{e.hidden=!0;const n=e.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function It(t,e,n,s=""){return`
      <nav class="story-footer story-footer--reading${s?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${a(e)}" ${e?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${a(t)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
            <span>\u95B1\u8B80\u6A21\u5F0F</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${a(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </nav>
    `}function ge(t,e,n="",s=""){const l=q(t),o=window.TonerApp?.renderCoverSlotHtml,d=window.TonerApp?.renderExternalRelatedMediaHtml;if(l==="digest"){const x=t.background||t.digest||t.summary||"",A=gt(t),M=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null,E=typeof d=="function"?d(t):"",I=H(x,"story-paragraph"),k=ot(et(t)),C=T(t.published_at),O=Q(t.published_at),_=`<time class="story-time"${O?` datetime="${a(O)}"`:""} itemprop="datePublished">${a(C)}</time>`,tt=typeof o=="function"?o(t,e,"\u9078\u8B80",_,{headingTag:"h1",itemprop:"headline"}):"",Pt=[];M&&!M.isPrimarySource&&A&&j(A.url)&&Pt.push({publisherId:A.publisherId||"",source:A.publisher||"\u539F\u59CB\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:A.url});const Dt=pe(t,Pt),Ft=!E&&A&&j(A.url),be=`
        <div class="story-top-actions">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${a(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
            <span>\u95B1\u8B80\u6A21\u5F0F</span>
          </button>
          ${v||""}
        </div>
      `;return`
        <article class="story-card list-active-card is-hydrating-in" data-fp="${a(e)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${be}
          ${tt}
          ${k}
          ${I?`<div class="story-lead" itemprop="articleBody">${I}</div>`:""}
          ${Ft||E||Dt?`
            <footer class="story-footer story-footer--digest">
              ${Ft?Xt(A.url,A.publisher):""}
              ${E}
              ${Dt}
            </footer>
          `:""}
          ${It(e,n,s)}
        </article>
      `}const r=i.detailLoadingFp===e&&!i.detailCache.has(e),p=i.detailCache.has(e)?i.detailCache.get(e):t,u=!!i.editionDetailExpanded,c=Z(p).length,g=Y(p.background),f=T(p.published_at),w=Q(p.published_at),h=`<time class="story-time"${w?` datetime="${a(w)}"`:""} itemprop="datePublished">${a(f)}</time><span class="story-source-count">${c} \u5247\u4F86\u6E90</span>`,$=typeof o=="function"?o(p,e,"\u591A\u6E90\u5F59\u6574",h,{headingTag:"h1",itemprop:"headline"}):"";let b="";r?b=`
        ${g?`<p class="story-lead" itemprop="articleBody">${a(g)}</p>`:""}
        ${se()}
      `:u?b=ie(p):g&&(b=`<p class="story-lead" itemprop="articleBody">${a(g)}</p>`);const y=i.highlightedFp===e,v=Lt(p,e,{expanded:!0}),S=`
      <div class="story-top-actions">
        <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${a(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
          <span>\u6536\u5408</span>
        </button>
        <button type="button" class="action-btn reader-mode-toggle-btn" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
          <span>\u95B1\u8B80\u6A21\u5F0F</span>
        </button>
        ${v}
      </div>
    `;return`
      <article class="story-card list-active-card ${u&&!r?"is-expanded":""} ${y?"is-share-target":""} is-hydrating-in" data-fp="${a(e)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${S}
        ${$}
        ${b}
        ${It(e,n,s,v)}
      </article>
    `}function P(t,e,n,s){let l=document.querySelector(t);!l&&s&&(l=document.createElement("meta"),l.setAttribute(e,n),document.head.appendChild(l)),l&&l.setAttribute("content",String(s||""))}function fe(){const t=typeof V=="function"?V():i.siteConfig?.brand||{},e=String(t?.name||"Public News Excerpt Reader").trim(),n=String(t?.description||"").trim();let s="",l="",o=!1;if(i.view==="live"&&i.activeItemFp){const u=i.activeItemFp,c=i.detailCache.get(u)||(i.articles||[]).find((g,f)=>String(g?.fp||`item-${f}`)===u)||null;c&&c.title&&(s=String(c.title).trim(),l=Y(c.background||c.digest||c.summary||"")||n,o=!0)}else if(i.view==="topics"&&i.expandedTopicId){const u=(i.topics||[]).find((c,g)=>String(c?.id||`topic-${g}`)===i.expandedTopicId);u&&(s=String(u.issue_title||u.title||"").trim(),l=Y(u.summary||u.context||u.latest_observation||"")||n,o=!!s)}const d=m.introDashboard||document.getElementById("intro-dashboard"),r=m.introWeatherBlock||document.getElementById("intro-weather-block"),p=m.introEmergencyBlock||document.getElementById("intro-emergency-block");r&&r.setAttribute("role","complementary"),p&&p.setAttribute("role","complementary"),o&&s?(document.title=`${s}\uFF5C${e}`,document.documentElement.setAttribute("data-reader-article","true"),d&&d.setAttribute("role","complementary"),P('meta[property="og:type"]',"property","og:type","article"),P('meta[property="og:title"]',"property","og:title",s),l&&(P('meta[property="og:description"]',"property","og:description",l),P('meta[name="description"]',"name","description",l))):(document.title=e,document.documentElement.removeAttribute("data-reader-article"),d&&d.removeAttribute("role"),P('meta[property="og:type"]',"property","og:type","website"),P('meta[property="og:title"]',"property","og:title",e),n&&(P('meta[property="og:description"]',"property","og:description",n),P('meta[name="description"]',"name","description",n)))}function F(){if(!m.storyList)return;if(Vt(),fe(),m.editionHeading&&(m.editionHeading.textContent=jt[i.view]||"\u65B0\u805E"),m.editionDate&&(m.editionDate.textContent=i.editionDateYYMMDD?G(i.editionDateYYMMDD):G(nt())),i.view==="about")return re();if(i.view==="timeline")return ae();if(i.view==="topics"){const c=de()||[];pt(m.storyList),rt();const g=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof g=="function"&&c.length){const f=new Map;c.forEach(($,b)=>{f.set(String($.id||`topic-${b}`),$)});const w=$=>{const b=$?.getAttribute("data-toggle-topic")||"",y=f.get(b);!y||$.dataset.coverRequested==="1"||($.dataset.coverRequested="1",g(y,b).then(v=>{if(!v||Array.isArray(v)&&!v.length||i.view!=="topics")return;const S=$.querySelector(".story-gradient-cover");S&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(S,v,"",{isHero:!1})}))},h=[...m.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){N=new IntersectionObserver(($,b)=>{for(const y of $)y.isIntersecting&&(b.unobserve(y.target),w(y.target))},{rootMargin:"260px 0px",threshold:0});for(const $ of h)N.observe($)}else h.slice(0,8).forEach(w)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){m.storyList.innerHTML=ct(6);return}const t=ft();if(!t.length){const c=!at();m.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${c?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const e=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(e){const c=t.findIndex((g,f)=>String(g.fp||`item-${f}`)===e);c>=n&&(n=c+6,i.visibleStoryCount=n)}const s=t.slice(0,n),l=t.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,o=[];let d=[];const r=()=>{d.length&&(o.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${d.join("")}</div>`),d=[])},p=new Map;s.forEach((c,g)=>{const f=String(c.fp||`item-${g}`);if(p.set(f,c),i.activeItemFp===f){r();const w=g>0?t[g-1]:null,h=g<t.length-1?t[g+1]:null,$=w?String(w.fp||`item-${g-1}`):"",b=h?String(h.fp||`item-${g+1}`):"";o.push(ge(c,f,$,b));return}q(c)==="edition"?(r(),o.push(me(c,f))):d.push(ue(c,f))}),r(),l&&o.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>'),m.storyList.innerHTML=o.join(""),pt(m.storyList),rt();const u=[...m.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&u.length){N=new IntersectionObserver((g,f)=>{for(const w of g){if(!w.isIntersecting)continue;f.unobserve(w.target);const h=w.target.getAttribute("data-fp")||"",$=p.get(h);$&&(q($)==="edition"?At($,h):xt($,h))}},{rootMargin:"160px 0px",threshold:0});let c=0;for(const g of u){const f=g.getAttribute("data-fp")||"";f&&(g.classList.contains("edition-preview-card")?st.has(f)||N.observe(g):c<16&&!it.has(f)&&(c+=1,N.observe(g)))}}if(e){const c=t.findIndex((b,y)=>String(b.fp||`item-${y}`)===e),g=c>=0?t[c]:null,f=g&&i.detailCache.has(e)?i.detailCache.get(e):g,w=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;f&&typeof w=="function"&&w(f,e).then(b=>{if(!b||Array.isArray(b)&&!b.length||i.activeItemFp!==e)return;const v=m.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(e)}"]`)?.querySelector(".story-gradient-cover");v&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(v,b,"",{isHero:!0})});const h=c>0?t[c-1]:null,$=c>=0&&c<t.length-1?t[c+1]:null;for(const[b,y]of[[$,c+1],[h,c-1]]){if(!b)continue;const v=String(b.fp||`item-${y}`);q(b)==="edition"?At(b,v):xt(b,v)}}}function he(t){switch(t){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function X(t){t&&(t.removeAttribute("role"),t.removeAttribute("tabindex"),t.removeAttribute("aria-expanded"),t.removeAttribute("aria-label"))}function _t(){const t=m.introEmergencyBlock,e=m.introEmergencyList,n=m.introEmergencyMeta,s=m.introEmergencyToggle,l=m.introEmergencyControls,o=m.introEmergencyCats,d=m.introEmergencyExpiredToggle;if(!t||!e)return;const r=(typeof z=="function"?z():i.siteConfig)?.frontend?.alerts||{};if(r.enabled===!1){t.hidden=!0;return}t.hidden=!1;const p=String(r.source_name||"").trim();if(!i.introEmergencyLoaded){t.classList.add("is-collapsed"),t.classList.remove("is-clickable"),X(t),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),l&&(l.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const u=i.introEmergencyError;if(u){t.classList.remove("is-collapsed","is-clickable"),X(t);const y=u.timestamp?T(u.timestamp):"";n&&(n.textContent=y?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${y}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),l&&(l.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${a(u.message||`${p||"\u793A\u8B66"} ${u.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${a(`[ERROR LOG] ${u.timestamp||""}
URL: ${u.url||""}
Detail: ${u.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const c=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],g=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],f=c.filter(y=>y.isExpired).length;if(!i.introEmergencyExpanded){const y=c.length>0;if(t.classList.add("is-collapsed"),t.classList.toggle("is-clickable",y),y?(t.setAttribute("role","button"),t.setAttribute("tabindex","0"),t.setAttribute("aria-expanded","false"),t.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):X(t),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),l&&(l.hidden=!0),!g.length){n&&(n.textContent=f>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${f} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),e.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const v=g.length,x=((Number(i.introEmergencyTickerIdx)||0)%v+v)%v;i.introEmergencyTickerIdx=x;const A=g[x],M=A.summary||A.title||"";n&&(n.textContent=v>1?`\u751F\u6548\u4E2D ${v} \u5247 \xB7 ${x+1}/${v} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),e.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${v>1?"is-flipping":""}" data-ticker-index="${x}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${a(A.category)}</span>
            <p class="intro-emergency-ticker-summary">${a(M)}</p>
          </div>
        </div>
      `;return}t.classList.remove("is-collapsed","is-clickable"),X(t);const w=i.introEmergencyShowExpired?c:g,h=[];for(const y of w){const v=String(y?.category||"").trim();v&&!h.includes(v)&&h.push(v)}i.introEmergencyCategory!=="all"&&!h.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const $=typeof bt=="function"?bt():g,b=i.introEmergencyUpdatedAt?T(i.introEmergencyUpdatedAt):"";if(n){const y=p?`${p} `:"",v=g.length?`${y}\u751F\u6548\u4E2D ${g.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=b?`${v} \xB7 \u66F4\u65B0 ${b}`:v}if(l){const y=c.length>0;if(l.hidden=!y,y){if(o){const v=[{value:"all",label:`\u5168\u90E8\uFF08${w.length}\uFF09`},...h.map(S=>({value:S,label:`${S}\uFF08${w.filter(x=>x.category===S).length}\uFF09`}))];o.innerHTML=v.map(S=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${a(S.value)}" aria-pressed="${i.introEmergencyCategory===S.value?"true":"false"}">${a(S.label)}</button>`).join("")}d&&(d.hidden=f===0,d.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),d.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${f}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!$.length){const y=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let v="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";y&&w.length>0?v="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&f>0&&(v=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${f} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),e.innerHTML=`<div class="intro-emergency-empty">${a(v)}</div>`;return}e.innerHTML=$.map(y=>{const v=y.updatedAt?`\u66F4\u65B0 ${T(y.updatedAt)}`:"",S=[y.author||y.source,v].filter(Boolean),x=y.effectiveStr||y.effective||"",A=y.expiresStr||y.expires||"",M=x&&A?`${x} \uFF5E ${A}`:x?`${x} \u8D77`:A?`\u81F3 ${A}`:"",E=y.cap_url||y.url||"",k=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(E)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",C=E&&j(E)?`<a class="intro-emergency-link" href="${a(E)}" target="_blank" rel="noopener noreferrer">${k}</a>`:"";return`
          <div class="intro-emergency-item ${y.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${a(y.category)}</span>
              ${y.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${a(S.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${a(y.title)}</h3>
            ${M?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${a(M)}</p>`:""}
            ${y.summary?`<p class="intro-emergency-summary">${a(y.summary)}</p>`:""}
            ${C}
          </div>
        `}).join("")}function Ht(){const t=m.introWeatherBlock||document.getElementById("intro-weather-block"),e=m.introWeatherGrid,n=m.introWeatherMeta,s=m.introWeatherNote;if(!e)return;const l=(typeof z=="function"?z():i.siteConfig)?.frontend?.weather||{},o=Array.isArray(l.locations)&&l.locations.length>0;if(l.enabled===!1||!o){t&&(t.hidden=!0);return}t&&(t.hidden=!1);const d=String(l.region_label||(typeof z=="function"?z():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",r=String(l.source_label||"Open-Meteo").trim()||"Open-Meteo",p=String(l.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${d}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),u=i.introWeather;if(!u||!Array.isArray(u.days)||!u.days.length){if(n&&(n.textContent=`${r} \xB7 ${d}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){e.innerHTML=Array.from({length:7},(c,g)=>`
          <div class="intro-weather-day is-skeleton ${g===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}e.innerHTML=`<div class="intro-weather-empty">${a(p)}</div>`;return}n&&(n.textContent=`${u.regionLabel||d} \xB7 ${u.source||r}`),s&&(u.summaryNote?(s.hidden=!1,s.textContent=u.summaryNote):(s.hidden=!0,s.textContent="")),e.innerHTML=u.days.slice(0,7).map(c=>{const g=Number.isFinite(Number(c.tempLow))&&Number.isFinite(Number(c.tempHigh))?`${c.tempLow}\xB0\u2013${c.tempHigh}\xB0`:"\u2014",f=Number.isFinite(Number(c.popMax))?`\u964D\u96E8 ${c.popMax}%`:"";return`
          <div class="intro-weather-day ${c.isToday?"is-today":""}">
            <span class="intro-weather-wd">${a(c.weekday||"")}</span>
            <span class="intro-weather-date">${a(c.dateLabel||c.date||"")}</span>
            ${he(c.icon)}
            <span class="intro-weather-cond">${a(c.condition||"")}</span>
            <span class="intro-weather-temp">${a(g)}</span>
            ${f?`<span class="intro-weather-pop">${a(f)}</span>`:""}
          </div>
        `}).join("")}function Bt(){const t=m.introSummaryBody,e=m.introSummaryMeta,n=m.introSummaryToggle,s=m.introSummaryFoot||document.getElementById("intro-summary-foot");if(!t)return;const l=i.introSummary;if(!l){if(e&&(e.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){t.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}t.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(e){const c=l.updated_at?` \xB7 ${T(l.updated_at)}`:"";e.textContent=`${l.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${c}`}const o=Array.isArray(l.highlights)?l.highlights:[],d=Array.isArray(l.full_sections)?l.full_sections:[],r=d.length>0;s&&(s.hidden=!r),n&&(n.hidden=!r,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const p=o.length?`<ul class="intro-summary-highlights">${o.slice(0,3).map(c=>`
          <li class="intro-summary-highlight-item">
            ${D(c.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${a(c.text||c.summary||"")}</span>
          </li>`).join("")}</ul>`:"",u=r?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${d.map(c=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${D(c.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${a(c.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${a(c.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";t.innerHTML=`
      <p class="intro-summary-lead">${a(l.lead_summary||"")}</p>
      ${p}
      ${u}
    `}function Nt(){const t=m.introFocusList,e=m.introFocusMeta;if(!t)return;const n=typeof vt=="function"?vt(4):[];if(e&&(e.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),!n.length){if(!i.feedsLoaded){t.innerHTML=Array.from({length:4},()=>`
          <div class="intro-focus-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
            <div class="intro-focus-skeleton-lines">
              <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
              <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
            </div>
          </div>
        `).join("");return}t.innerHTML='<div class="intro-focus-empty">\u76EE\u524D\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const s=window.TonerApp?.renderGradientCoverCardHtml,l=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(t.innerHTML=n.map(o=>{const d=o.sourceItem||o,r=o.publishedAt?T(o.publishedAt):"",p=[];r&&p.push(`<time class="story-time">${a(r)}</time>`),o.outletCount>0&&p.push(`<span class="story-gradient-tag">${o.outletCount} \u5247</span>`);const u=p.join(""),c=typeof s=="function"?s(d,o.fp,o.category||"\u7126\u9EDE",u):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${a(o.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${a(o.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${u}</div>
                </div>
                <div class="story-gradient-cover-title">${a(o.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${a(o.fp)}">
            ${c}
          </button>
        `}).join(""),pt(t),U&&(U.disconnect(),U=null),typeof l=="function"){const o=new Map;n.forEach(p=>{const u=String(p.fp||"").trim();u&&o.set(u,p)});const d=p=>{const u=p?.getAttribute("data-intro-focus-fp")||"",c=o.get(u);if(!c||p.dataset.coverRequested==="1")return;p.dataset.coverRequested="1";const g=c.sourceItem||c;l(g,u).then(f=>{if(!f||Array.isArray(f)&&!f.length)return;const w=p.querySelector(".story-gradient-cover");w&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(w,f,"",{isHero:!1})})},r=[...t.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&r.length){U=new IntersectionObserver((p,u)=>{for(const c of p)c.isIntersecting&&(u.unobserve(c.target),d(c.target))},{rootMargin:"280px 0px",threshold:0});for(const p of r)U.observe(p)}else r.forEach(d)}}function ye(){_t(),Ht(),Bt(),Nt(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:Kt,syncNavUI:Qt,updateTabIndicator:Ct,renderDashboard:Mt,renderStories:F,renderIntroDashboard:ye,renderIntroEmergencyBlock:_t,renderIntroWeatherBlock:Ht,renderIntroSummaryBlock:Bt,renderIntroFocusBlock:Nt})})();
