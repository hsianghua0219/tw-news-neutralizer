(()=>{const{VIEW_LABELS:Be,WEEKDAY_LABELS:Ne,state:i,els:u,isCategoryEnabled:Pe,saveStoredPrefs:De,escapeHtml:a,formatParagraphsHtml:H,isSafeHttpUrl:F,getCategory:ae,getSoftToneClass:j,getTags:J,getContentType:R,buildShortLead:le,formatTime:C,formatFullEditionDate:O,getTaipeiTodayYYMMDD:K,getResetAnchorInfo:Fe,normalizeSources:Y,normalizeStructuredPerspectives:ce,parseTopicPerspectives:je,getDigestLink:de,getRelatedNewsLinks:Re,findGeneratedEdition:qe,getFilteredArticles:pe,getLongTermTopics:ue,getTimelineNodes:me,getFilteredEmergencyAlerts:fe,getIntroFocusItems:ge,normalizeSafeArticleFile:he,getSiteConfig:W,getSiteBrand:ye,getSiteTimezone:G,getCoreRssPublishers:ve,resolvePublisherInfo:Z,resolvePublisherDisplayName:be}=window.TonerApp,$e=1024,Ue=["RSS / Bing \u6AA2\u7D22","\u7BE9\u9078\u53BB\u91CD","AI \u6574\u7406","\u4E09\u5206\u652F\u5373\u6642\u8207\u6B78\u6A94","GitHub Pages \u6574\u5408","\u524D\u7AEF\u95B1\u8B80\u5668"],ze=[{name:"Bing / Google News RSS",role:"\u65B0\u805E\u7DDA\u7D22\u6AA2\u7D22",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"\u6458\u8981\u8207\u89C0\u9EDE\u6574\u7406",url:"https://ai.google.dev/",anchorTarget:""},{name:"GitHub Actions / Pages",role:"\u4E09\u5206\u652F\u81EA\u52D5\u6B78\u6A94\u8207\u975C\u614B\u8A17\u7BA1",url:"https://docs.github.com/pages",anchorTarget:""},{name:"Open-Meteo \xB7 NCDR",role:"\u5168\u81FA\u4E03\u65E5\u6C23\u8C61\u8207\u516C\u5171\u707D\u9632\u793A\u8B66",url:"https://open-meteo.com/",anchorTarget:""},{name:"Noto Fonts",role:"\u7E41\u9AD4\u4E2D\u6587\u896F\u7DDA\u8207\u7121\u896F\u7DDA\u6392\u7248",url:"https://fonts.google.com/noto",anchorTarget:""},{name:"\u5404\u516C\u958B\u65B0\u805E\u5A92\u9AD4",role:"\u8DF3\u8F49\u81F3\u4E0B\u65B9\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let E=null,B=null,N=null,q=null;const Q=new Set,X=new Set;function Oe(){B&&(B.disconnect(),B=null),N&&(N.disconnect(),N=null)}function ee(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(B=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(B&&(B.disconnect(),B=null),Ye())},{rootMargin:"420px 0px",threshold:0}),B.observe(e))}function Ye(){if(i.view==="live"){const e=pe(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,D();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),D())});return}if(i.view==="topics"){const e=ue(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,D());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=me(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(c=>c.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,D();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(c=>{c>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),D())})}}function we(e,t){if(!e||!t||Q.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;Q.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function ke(e,t){if(!e||!t||X.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;X.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function P(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof j=="function"?j(n):"tone-0",t].filter(Boolean).join(" ")}">${a(n)}</span>`:""}function te(e){return e.length?`<div class="tag-row">${e.map(t=>P(`#${t}`,"tag-chip")).join("")}</div>`:""}function xe(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!u.navInner)return;E||(E=u.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),E.className="pub-tab-indicator",E.setAttribute("aria-hidden","true"),E.parentElement||u.navInner.appendChild(E));const n=u.viewButtons.find(o=>o.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),c=Math.max(16,Math.round(n.offsetWidth-20));if(t){E.classList.add("is-repositioning"),E.style.setProperty("--indicator-w",`${c}px`),E.style.setProperty("--indicator-x",`${s}px`),E.offsetWidth,E.classList.remove("is-repositioning");return}E.style.setProperty("--indicator-w",`${c}px`),E.style.setProperty("--indicator-x",`${s}px`)}function We(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of u.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),c=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",c?"true":"false")}De({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&D()}function ne(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function Ge(){const e=i.view==="about",t=ne();for(const n of u.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");u.catAllButton&&(u.catAllButton.setAttribute("aria-pressed",t?"true":"false"),u.catAllButton.classList.toggle("is-active",t));for(const n of u.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),c=!t&&Pe(s);n.setAttribute("aria-pressed",c?"true":"false"),n.classList.toggle("is-active",c)}u.categoryBar&&(u.categoryBar.hidden=e),u.controlsWrap&&(u.controlsWrap.hidden=e),u.zoomBar&&(u.zoomBar.hidden=i.view!=="timeline");for(const n of u.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(xe)}function Ze(e,t){if(!F(e))return"";const s=`\u8A2A\u554F${(typeof be=="function"?be(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${a(e)}" target="_blank" rel="noopener noreferrer">${a(s)}</a>`}function se(e){const t=F(e.url)?e.url:"",n=typeof Z=="function"?Z({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",c=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),o=n?.id||e.publisherId||s,r=`
      <span class="related-report-pub soft-pill ${typeof j=="function"?j(o):"tone-0"}" title="${a(s)}">${a(s)}</span>
      <span class="related-report-title">${a(c)}</span>
    `;return t?`
        <a class="related-report-item" href="${a(t)}" target="_blank" rel="noopener noreferrer" title="${a(`${s}\uFF1A${c}`)}">
          ${r}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${a(`${s}\uFF1A${c}`)}">
        ${r}
      </div>
    `}function Ve(e){return!e||!e.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${a(e.fp)}" data-open-edition-fp="${a(e.fp)}" title="${a(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${a(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Je(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(p=>String(p?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),c=String(e.article_file||n?.article_file||"").trim(),o=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(c)&&!c.includes("..")?c:"",d=e.published_at?C(e.published_at):"",r=d?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${d}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${a(t)}" data-open-edition-fp="${a(t)}"${o?` data-open-edition-file="${a(o)}"`:""} title="${a(s)}">
          <span class="topic-edition-badge">${a(r)}</span>
          <span class="topic-edition-title">${a(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Se(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(o=>{if(!o||typeof o!="object")return!1;const d=String(o.note||o.update_note||"").trim();return d?!n.includes(d):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(o=>{const d=String(o.note||o.update_note||"").trim(),r=o.updated_at?C(o.updated_at):"",p=r?`\u5F8C\u7E8C\u9032\u5C55\u30FB${r}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${a(p)}</span></div>
            <div class="topic-perspective-content">${H(d,"topic-para")||`<p class="topic-para">${a(d)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}function U(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function Ke(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Ae(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),c=document.getElementById("metric-monthly-tokens"),o=document.getElementById("metric-monthly-note"),d=Ke();if(!e&&!d)return;const r=i.systemStatus,p=Fe(Date.now(),r?.daily_reset_hour??r?.quota_reset_hour??0);if(e)if(!r)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${p.resetLabel}`),c&&(c.textContent="0 tokens"),o&&(o.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${p.resetLabel}`);else{const y=r.latest_edition||{},l=Number.isFinite(Number(r.edition_total_count))?Number(r.edition_total_count):(i.articles||[]).filter(x=>x&&R(x)==="edition").length,g=Date.now()-864e5;let m=0,w=0;for(const x of i.articles||[]){if(!x)continue;const I=new Date(x.published_at||"").getTime();(!Number.isFinite(I)||I>=g)&&(R(x)==="edition"?m+=1:w+=1)}const f=Array.isArray(r.recent_editions)?r.recent_editions:[],$=x=>String(x?.cycle_date||x?.date||"").trim(),b=$(r.latest_edition),h=f.filter(x=>x&&$(x)===p.cycleYYMMDD),v=h.reduce((x,I)=>x+Number(I.total_tokens||0),0),k=r.daily_usage&&typeof r.daily_usage=="object"?r.daily_usage[p.cycleYYMMDD]:void 0,S=k!==void 0&&Number.isFinite(Number(k))?Math.max(Number(k),v):h.length?v:b&&b!==p.cycleYYMMDD?0:Number(r.total_usage?.total_tokens||0),A=f.filter(x=>x&&$(x).startsWith(`${p.cycleYM}/`)),M=A.reduce((x,I)=>x+Number(I.total_tokens||0),0),L=r.monthly_usage&&typeof r.monthly_usage=="object"?r.monthly_usage[p.cycleYM]:void 0,T=L!==void 0&&Number.isFinite(Number(L))?Math.max(Number(L),M):A.length?M:b&&!b.startsWith(`${p.cycleYM}/`)?0:Number(r.total_usage?.total_tokens||0);if(e.textContent=`${l} \u7BC7`,t&&(t.textContent=`${m} / ${w}`),n&&(n.textContent=`${Number(S||0).toLocaleString()} tokens`),s){const x=r.updated_at||y.generated_at;s.textContent=x?`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09\xB7 ${C(x)}`:`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09`}c&&(c.textContent=`${Number(T||0).toLocaleString()} tokens`),o&&(o.textContent=`\u672C\u6708\u7528\u91CF\uFF08${p.cycleYM} \xB7 ${p.resetLabel}\uFF09`)}if(d){const y=r?.storage||{},g=String(y.mode||"").trim().toLowerCase()==="local_json",m=i.githubMeta,w=Number(y.quota_mb??y.total_mb??r?.repo_quota_mb??$e),f=Number.isFinite(w)&&w>0?w:$e,$=m&&typeof m.usedMb=="number"&&Number.isFinite(m.usedMb)?m.usedMb:Number(y.used_mb??r?.repo_used_mb??NaN);if(Number.isFinite($)&&$>=0){const M=Math.min(f,$),L=Math.max(0,f-M),T=Math.min(100,Math.max(0,M/f*100));d.sourceEl.textContent=m?.fullName?`GitHub \xB7 ${m.fullName}`:g?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",d.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${U(M)}\uFF08${T.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${U(L)}\uFF08\u57FA\u6E96 ${U(f)}\uFF09`,d.fillEl.style.width=`${T.toFixed(1)}%`,d.trackEl.setAttribute("aria-valuenow",T.toFixed(1))}else d.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:g?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",d.figuresEl.textContent=g?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${U(f)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${U(f)}\uFF09`,d.fillEl.style.width="0%",d.trackEl.setAttribute("aria-valuenow","0");const b=r?.updated_at||r?.latest_edition?.generated_at||m?.pushedAt||m?.updatedAt,h=b?C(b):"\u2014",v=r?.last_github_sync_at||m?.pushedAt||"",k=v?C(v):"\u5F85\u6BCF\u65E5\u540C\u6B65",S=String(y.retention_policy||r?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),A=String(r?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();g||!i.githubRepo&&!m&&!r?.last_github_sync_at?d.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${h} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${S}`:d.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${h} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${k} \xB7 \u4FDD\u7559\uFF1A${S} \xB7 \u914D\u984D\uFF1A${A}`}}function ut(e,t){const n=a(e?.label||t),s=Array.isArray(e?.points)?e.points.map(o=>String(o||"").trim()).filter(Boolean):[],c=s.length?`<ul>${s.map(o=>`<li>${H(o,"side-point-para")||a(o)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${c}</div>`}function Qe(){return`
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
    `}function Xe(e){const t=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let n=Y(e);const s=de(e);if(t&&!t.isPrimarySource&&s&&F(s.url)){const f=s.url.replace(/\/+$/,"").toLowerCase();n.some(b=>String(b.url||"").replace(/\/+$/,"").toLowerCase()===f)||(n=[{publisherId:s.publisherId||"",source:s.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:s.url},...n])}const c=ce(e.perspectives),o=Ce(c,"\u89C0\u9EDE\u6574\u7406"),d=n.length?`<div class="related-report-list">${n.map(f=>se(f)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',r=J(e),p=te(r),y=Je(e.previous_edition),l=H(e.background,"story-paragraph"),g=Se(e.updates,e.background),m=H(e.notice,"notice-paragraph"),w=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"";return`
      <div class="story-expanded-body is-hydrating-in">
        ${p}
        ${y}
        ${l?`<div class="story-background">${l}</div>`:""}
        ${g}
        ${o}
        ${m?`<div class="notice-card"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${m}</div>`:""}
        ${w}
        <div class="sources-panel">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${n.length}\uFF09</span>
          ${d}
        </div>
      </div>
    `}function et(){if(!u.storyList)return;const e=typeof ye=="function"?ye():i.siteConfig?.brand||{},t=Array.isArray(e.pipeline_steps)&&e.pipeline_steps.length?e.pipeline_steps:Ue,n=Array.isArray(e.credits)&&e.credits.length?e.credits:ze,s=t.map((r,p)=>`<span class="pipeline-step">${a(r)}</span>${p<t.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),c=n.map(r=>r.anchorTarget?`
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
      `).join(""),o=typeof ve=="function"?ve():[],d=o.length?o.map(r=>`
      <a class="about-item-card about-item-card--rss" href="${a(r.url)}" target="_blank" rel="noopener noreferrer" title="${a(`${r.name} \u2014 ${r.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${r.tag?P(r.tag,"badge"):""}
            <strong class="about-item-title">${a(r.name)}</strong>
          </div>
          <span class="about-item-url">${a(r.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';u.storyList.innerHTML=`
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
          <div class="about-cards-list">${c}</div>
        </section>

        <section id="about-media-rss-section" class="panel-card about-section">
          <h3 class="panel-title">\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE</h3>
          <div class="about-cards-list">${d}</div>
        </section>
      </div>
    `,Ae()}function tt(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const l=i.editionDateYYMMDD||K();return{key:l,label:l,level:"day"}}const s=typeof G=="function"?G():"Asia/Taipei",c=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),o=Object.fromEntries(c.formatToParts(n).map(l=>[l.type,l.value])),d=Number(o.year),r=Number(o.month),p=Number(o.day),y=Ne[new Date(Date.UTC(d,r-1,p)).getUTCDay()]||"";if(t==="year")return{key:`${d}`,label:`${d} \u5E74`,level:"year"};if(t==="month")return{key:`${d}-${r}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const l=Math.ceil((p+new Date(Date.UTC(d,r-1,1)).getUTCDay())/7);return{key:`${d}-${r}-W${l}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708 \u7B2C ${l} \u9031`,level:"week"}}return{key:`${d}-${r}-${p}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708 ${String(p).padStart(2,"0")} \u65E5\uFF08${y}\uFF09`,level:"day"}}function nt(){if(!u.storyList)return;if(!i.feedsLoaded){u.storyList.innerHTML=ie(5);return}const e=me();if(!e.length){u.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',u.zoomHint&&(u.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(f=>f.weight>=n):e,c=!1;if(!s.length){const f=Math.max(...e.map(b=>b.weight)),$=new Set([...e].sort((b,h)=>h.weight-b.weight).slice(0,Math.min(3,t)).filter(b=>b.weight>=f*.85).map(b=>b.id));s=e.filter(b=>$.has(b.id)),c=!0}if(u.zoomHint){const f=t-s.length;n===0?u.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:c?u.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:u.zoomHint.textContent=f>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const o=s.length,d=Math.max(36,Number(i.visibleTimelineCount)||36),r=s.slice(0,d),p=o>r.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,y=e[t-1],l=typeof G=="function"?G():"Asia/Taipei",g=y?.timestamp?O(new Intl.DateTimeFormat("en-CA",{timeZone:l,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(y.timestamp)).replace(/-/g,"/")):O(i.editionDateYYMMDD||K());let m="";const w=r.map(f=>{const $=tt(f.timestamp,i.timelineZoom),b=$.key!==m?(m=$.key,`<div class="chronicle-stamp chronicle-stamp--${$.level}" role="heading" aria-level="3">${a($.label)}</div>`):"",h=[`chronicle-item--tier-${f.tier}`,f.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",f.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),v=[];f.inTopic&&v.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),f.isNewStage?v.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):f.updateCount>0&&v.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),f.outletCount>=3&&v.push(`<span class="chronicle-cue">${f.outletCount}\u6E90</span>`);const k=f.inTopic&&f.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${f.topicTitle}\uFF08\u6B0A\u91CD ${f.weight}\uFF09`:`${f.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${f.weight}\uFF09`;return`
          ${b}
          <div class="chronicle-item ${h}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${a(C(f.timestamp))}</span>
              ${P(f.category,"chronicle-cat-pill")}
              ${v.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${a(f.id)}" title="${a(k)}">${a(f.title)}</button>
          </div>
        `}).join("");u.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${w}
        ${p?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${a(g)}</div>
      </div>
    `,ee()}function st(e){const t=Y(e);if(t.length)return t;const n=Array.isArray(e.recent_titles)?e.recent_titles.map(o=>String(o||"").trim()).filter(Boolean):[],s=Array.isArray(e.sources)?e.sources.map(o=>String(o||"").trim()).filter(Boolean):[],c=Array.isArray(e.publisher_ids)?e.publisher_ids.map(o=>String(o||"").trim()).filter(Boolean):[];return n.map((o,d)=>{const r=c[d]||s[d]||s[0]||"",p=typeof Z=="function"?Z(r,"",o):{id:"",displayName:r||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:p.id||c[d]||"",source:p.displayName||r||"\u5A92\u9AD4\u4F86\u6E90",title:o,url:"",publishedAt:""}})}function Ce(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${a(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),c=Array.isArray(n?.points)?n.points.map(p=>String(p||"").trim()).filter(Boolean):[],o=s&&typeof j=="function"?j(s):"tone-0",d=s?`<div class="topic-perspective-actor"><span class="soft-pill ${o}">${a(s)}</span></div>`:"",r=c.length?c.map(p=>`<p class="topic-para">${a(p)}</p>`).join(""):"";return!d&&!r?"":`
                <div class="topic-perspective-row">
                  ${d}
                  ${r?`<div class="topic-perspective-content">${r}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function it(e){return!Array.isArray(e)||!e.length?"":`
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
    `}function rt(){if(!u.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){u.storyList.innerHTML=ie(4);return}const e=ue();if(!e.length){const r=!ne();u.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${r?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const r=e.findIndex((p,y)=>String(p.id||`topic-${y}`)===i.expandedTopicId);r>=t&&(t=r+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,c=n.map((r,p)=>{const y=String(r.id||`topic-${p}`),l=Number(r.report_count??r.hit_count??1),g=i.expandedTopicId===y,m=C(r.updated_at||r.created_at),w=`<time class="story-time">${a(m)}</time><span class="story-gradient-tag">${l} \u5247</span>`,f=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(r,y,"\u8B70\u984C",w):"";return`
          <button
            type="button"
            class="poker-topic-card ${g?"is-selected":""}"
            data-toggle-topic="${a(y)}"
            aria-expanded="${g?"true":"false"}"
          >
            ${f}
          </button>
        `}).join(""),o=e.find((r,p)=>String(r.id||`topic-${p}`)===i.expandedTopicId);let d="";if(o){const r=J(o),p=o.issue_title||o.title||"\u672A\u547D\u540D\u8B70\u984C",y=o.summary||o.context||o.latest_observation||"",l=Number(o.report_count??o.hit_count??1),g=qe(o),m=st(o),w=g?.fp&&(i.detailCache.get(g.fp)||(i.articles||[]).find(T=>String(T?.fp||"")===g.fp))||null,f=o.perspectives??o.stances??o.viewpoints??null,$=je(f),b=w?.perspectives?ce(w.perspectives):[],h=[],v=new Map;for(const T of[...$,...b]){const x=String(T?.actor||"").trim(),I=Array.isArray(T?.points)?T.points.map(_=>String(_||"").trim()).filter(Boolean):[];if(!(!x&&!I.length))if(x&&v.has(x)){const _=v.get(x);for(const z of I)_.points.includes(z)||_.points.push(z)}else{const _={actor:x,points:[...new Set(I)]};h.push(_),x&&v.set(x,_)}}const k=String(w?.background||"").trim(),S=k?H(k,"story-paragraph"):"",A=w?.updates?Se(w.updates,k):"",M=Array.isArray(o.reflection)?o.reflection:[],L=m.length?`<div class="related-report-list">${m.map(T=>se(T)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>';d=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${a(i.expandedTopicId)}">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${l} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time">${a(C(o.updated_at||o.created_at))}</time>
          </div>
          <h3 class="story-title topic-dossier-title">${a(p)}</h3>
          ${te(r)}
          ${y?`<div class="story-background">${H(y,"story-paragraph")}</div>`:""}
          ${Ve(g)}
          <div class="story-expanded-body topic-expanded-body">
            ${S?`<div class="topic-linked-edition-body"><h4 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h4><div class="story-background">${S}</div>${A}</div>`:""}
            ${Ce(h,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${it(M)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${m.length}\uFF09</span>
              ${L}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${a(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return u.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${c}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${d}
    `,n}function ot(e,t=[]){const n=[...Array.isArray(t)?t:[],...Re(e)];if(!n.length)return"";const s=new Set,c=[];for(const d of n){const r=String(d.url||"").replace(/\/+$/,"").toLowerCase();r&&!s.has(r)&&(s.add(r),c.push(d))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${c.slice(0,4).map(d=>se({publisherId:d.publisherId||d.publisher_id||"",source:d.source||"\u76F8\u95DC\u5A92\u9AD4",title:d.title,url:d.url})).join("")}</div>`}function ie(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function at(e,t){const n=ae(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",c=C(e.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${a(t)}">
        <button type="button" class="digest-row-trigger" data-list-open="${a(t)}">
          ${P(n,"digest-cat-pill")}
          <span class="digest-row-title">${a(s)}</span>
          ${c?`<time class="digest-row-time story-time">${a(c)}</time>`:""}
        </button>
      </div>
    `}function Te(e,t,{expanded:n=!1}={}){const s=typeof he=="function"?he(e?.article_file||""):"";return`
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
    `}function lt(e,t){const n=ae(e),s=Y(e).length,c=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",o=le(e.background),d=C(e.published_at);return`
      <article class="list-two-line list-two-line--edition edition-preview-card" data-fp="${a(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${a(t)}">
          <div class="edition-card-meta">
            <span class="edition-kicker">\u591A\u6E90\u5F59\u6574</span>
            ${P(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${d?`<time class="edition-card-time story-time">${a(d)}</time>`:""}
          </div>
          <h3 class="edition-card-title">${a(c)}</h3>
          ${o?`<p class="edition-card-lead">${a(o)}</p>`:""}
        </button>
        <div class="edition-card-foot">
          ${Te(e,t,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${a(t)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </article>
    `}function re(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function oe(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>re(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&re(t)},{once:!0}),t.complete&&t.naturalWidth===0&&re(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Me(e,t,n,s=""){return`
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
    `}function ct(e,t,n="",s=""){const c=R(e),o=window.TonerApp?.renderCoverSlotHtml,d=window.TonerApp?.renderExternalRelatedMediaHtml;if(c==="digest"){const v=e.background||e.digest||e.summary||"",k=de(e),S=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,A=typeof d=="function"?d(e):"",M=H(v,"story-paragraph"),L=te(J(e)),T=C(e.published_at),x=`<time class="story-time">${a(T)}</time>`,I=typeof o=="function"?o(e,t,"\u9078\u8B80",x):"",_=[];S&&!S.isPrimarySource&&k&&F(k.url)&&_.push({publisherId:k.publisherId||"",source:k.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:k.url});const z=ot(e,_),He=!A&&k&&F(k.url);return`
        <article class="story-card list-active-card is-hydrating-in" data-fp="${a(t)}">
          ${I}
          ${L}
          ${M?`<div class="story-lead">${M}</div>`:""}
          ${He||A||z?`
            <div class="story-footer story-footer--digest">
              ${He?Ze(k.url,k.publisher):""}
              ${A}
              ${z}
            </div>
          `:""}
          ${Me(t,n,s)}
        </article>
      `}const r=i.detailLoadingFp===t&&!i.detailCache.has(t),p=i.detailCache.has(t)?i.detailCache.get(t):e,y=!!i.editionDetailExpanded,l=Y(p).length,g=le(p.background),m=C(p.published_at),w=`<time class="story-time">${a(m)}</time><span class="story-source-count">${l} \u5247\u4F86\u6E90</span>`,f=typeof o=="function"?o(p,t,"\u591A\u6E90\u5F59\u6574",w):"";let $="";r?$=`
        ${g?`<p class="story-lead">${a(g)}</p>`:""}
        ${Qe()}
      `:y?$=Xe(p):g&&($=`<p class="story-lead">${a(g)}</p>`);const b=i.highlightedFp===t,h=Te(p,t,{expanded:!0});return`
      <article class="story-card list-active-card ${y&&!r?"is-expanded":""} ${b?"is-share-target":""} is-hydrating-in" data-fp="${a(t)}">
        ${f}
        ${$}
        ${Me(t,n,s,h)}
      </article>
    `}function D(){if(!u.storyList)return;if(Oe(),u.editionHeading&&(u.editionHeading.textContent=Be[i.view]||"\u65B0\u805E"),u.editionDate&&(u.editionDate.textContent=i.editionDateYYMMDD?O(i.editionDateYYMMDD):O(K())),i.view==="about")return et();if(i.view==="timeline")return nt();if(i.view==="topics"){const l=rt()||[];oe(u.storyList),ee();const g=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof g=="function"&&l.length){const m=new Map;l.forEach(($,b)=>{m.set(String($.id||`topic-${b}`),$)});const w=$=>{const b=$?.getAttribute("data-toggle-topic")||"",h=m.get(b);!h||$.dataset.coverRequested==="1"||($.dataset.coverRequested="1",g(h,b).then(v=>{if(!v||Array.isArray(v)&&!v.length||i.view!=="topics")return;const k=$.querySelector(".story-gradient-cover");k&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(k,v,"",{isHero:!1})}))},f=[...u.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){N=new IntersectionObserver(($,b)=>{for(const h of $)h.isIntersecting&&(b.unobserve(h.target),w(h.target))},{rootMargin:"260px 0px",threshold:0});for(const $ of f)N.observe($)}else f.slice(0,8).forEach(w)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){u.storyList.innerHTML=ie(6);return}const e=pe();if(!e.length){const l=!ne();u.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${l?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const l=e.findIndex((g,m)=>String(g.fp||`item-${m}`)===t);l>=n&&(n=l+6,i.visibleStoryCount=n)}const s=e.slice(0,n),c=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,o=[];let d=[];const r=()=>{d.length&&(o.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${d.join("")}</div>`),d=[])},p=new Map;s.forEach((l,g)=>{const m=String(l.fp||`item-${g}`);if(p.set(m,l),i.activeItemFp===m){r();const w=g>0?e[g-1]:null,f=g<e.length-1?e[g+1]:null,$=w?String(w.fp||`item-${g-1}`):"",b=f?String(f.fp||`item-${g+1}`):"";o.push(ct(l,m,$,b));return}R(l)==="edition"?(r(),o.push(lt(l,m))):d.push(at(l,m))}),r(),c&&o.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>'),u.storyList.innerHTML=o.join(""),oe(u.storyList),ee();const y=[...u.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&y.length){N=new IntersectionObserver((g,m)=>{for(const w of g){if(!w.isIntersecting)continue;m.unobserve(w.target);const f=w.target.getAttribute("data-fp")||"",$=p.get(f);$&&(R($)==="edition"?we($,f):ke($,f))}},{rootMargin:"160px 0px",threshold:0});let l=0;for(const g of y){const m=g.getAttribute("data-fp")||"";m&&(g.classList.contains("edition-preview-card")?Q.has(m)||N.observe(g):l<16&&!X.has(m)&&(l+=1,N.observe(g)))}}if(t){const l=e.findIndex((b,h)=>String(b.fp||`item-${h}`)===t),g=l>=0?e[l]:null,m=g&&i.detailCache.has(t)?i.detailCache.get(t):g,w=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;m&&typeof w=="function"&&w(m,t).then(b=>{if(!b||Array.isArray(b)&&!b.length||i.activeItemFp!==t)return;const v=u.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");v&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(v,b,"",{isHero:!0})});const f=l>0?e[l-1]:null,$=l>=0&&l<e.length-1?e[l+1]:null;for(const[b,h]of[[$,l+1],[f,l-1]]){if(!b)continue;const v=String(b.fp||`item-${h}`);R(b)==="edition"?we(b,v):ke(b,v)}}}function dt(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function V(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function Ee(){const e=u.introEmergencyBlock,t=u.introEmergencyList,n=u.introEmergencyMeta,s=u.introEmergencyToggle,c=u.introEmergencyControls,o=u.introEmergencyCats,d=u.introEmergencyExpiredToggle;if(!e||!t)return;const r=(typeof W=="function"?W():i.siteConfig)?.frontend?.alerts||{};if(r.enabled===!1){e.hidden=!0;return}e.hidden=!1;const p=String(r.source_name||"NCDR").trim();if(!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),V(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),c&&(c.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const y=i.introEmergencyError;if(y){e.classList.remove("is-collapsed","is-clickable"),V(e);const h=y.timestamp?C(y.timestamp):"";n&&(n.textContent=h?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${h}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),c&&(c.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${a(y.message||`${p||"\u793A\u8B66"} CSV \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${a(`[ERROR LOG] ${y.timestamp||""}
URL: ${y.url||""}
Detail: ${y.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const l=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],g=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],m=l.filter(h=>h.isExpired).length;if(!i.introEmergencyExpanded){const h=l.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",h),h?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):V(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),c&&(c.hidden=!0),!g.length){n&&(n.textContent=m>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${m} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const v=g.length,S=((Number(i.introEmergencyTickerIdx)||0)%v+v)%v;i.introEmergencyTickerIdx=S;const A=g[S],M=A.summary||A.title||"";n&&(n.textContent=v>1?`\u751F\u6548\u4E2D ${v} \u5247 \xB7 ${S+1}/${v} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${v>1?"is-flipping":""}" data-ticker-index="${S}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${a(A.category)}</span>
            <p class="intro-emergency-ticker-summary">${a(M)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),V(e);const w=i.introEmergencyShowExpired?l:g,f=[];for(const h of w){const v=String(h?.category||"").trim();v&&!f.includes(v)&&f.push(v)}i.introEmergencyCategory!=="all"&&!f.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const $=typeof fe=="function"?fe():g,b=i.introEmergencyUpdatedAt?C(i.introEmergencyUpdatedAt):"";if(n){const h=p?`${p} `:"",v=g.length?`${h}\u751F\u6548\u4E2D ${g.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=b?`${v} \xB7 \u66F4\u65B0 ${b}`:v}if(c){const h=l.length>0;if(c.hidden=!h,h){if(o){const v=[{value:"all",label:`\u5168\u90E8\uFF08${w.length}\uFF09`},...f.map(k=>({value:k,label:`${k}\uFF08${w.filter(S=>S.category===k).length}\uFF09`}))];o.innerHTML=v.map(k=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${a(k.value)}" aria-pressed="${i.introEmergencyCategory===k.value?"true":"false"}">${a(k.label)}</button>`).join("")}d&&(d.hidden=m===0,d.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),d.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${m}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!$.length){const h=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let v="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";h&&w.length>0?v="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&m>0&&(v=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${m} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${a(v)}</div>`;return}t.innerHTML=$.map(h=>{const v=h.updatedAt?`\u66F4\u65B0 ${C(h.updatedAt)}`:"",k=[h.author||h.source,v].filter(Boolean),S=h.effectiveStr||h.effective||"",A=h.expiresStr||h.expires||"",M=S&&A?`${S} \uFF5E ${A}`:S?`${S} \u8D77`:A?`\u81F3 ${A}`:"",L=h.cap_url||h.url||"",T=L&&F(L)?`<a class="intro-emergency-link" href="${a(L)}" target="_blank" rel="noopener noreferrer">\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197</a>`:"";return`
          <article class="intro-emergency-item ${h.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${a(h.category)}</span>
              ${h.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${a(k.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${a(h.title)}</h3>
            ${M?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${a(M)}</p>`:""}
            ${h.summary?`<p class="intro-emergency-summary">${a(h.summary)}</p>`:""}
            ${T}
          </article>
        `}).join("")}function Le(){const e=u.introWeatherBlock||document.getElementById("intro-weather-block"),t=u.introWeatherGrid,n=u.introWeatherMeta,s=u.introWeatherNote;if(!t)return;const c=(typeof W=="function"?W():i.siteConfig)?.frontend?.weather||{},o=Array.isArray(c.locations)&&c.locations.length>0;if(c.enabled===!1||!o){e&&(e.hidden=!0);return}e&&(e.hidden=!1);const d=String(c.region_label||"\u5168\u81FA\u7D9C\u5408").trim()||"\u5168\u81FA\u7D9C\u5408",r=String(c.source_label||"Open-Meteo").trim()||"Open-Meteo",p=String(c.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${d}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),y=i.introWeather;if(!y||!Array.isArray(y.days)||!y.days.length){if(n&&(n.textContent=`${r} \xB7 ${d}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){t.innerHTML=Array.from({length:7},(l,g)=>`
          <div class="intro-weather-day is-skeleton ${g===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}t.innerHTML=`<div class="intro-weather-empty">${a(p)}</div>`;return}n&&(n.textContent=`${y.regionLabel||d} \xB7 ${y.source||r}`),s&&(y.summaryNote?(s.hidden=!1,s.textContent=y.summaryNote):(s.hidden=!0,s.textContent="")),t.innerHTML=y.days.slice(0,7).map(l=>{const g=Number.isFinite(Number(l.tempLow))&&Number.isFinite(Number(l.tempHigh))?`${l.tempLow}\xB0\u2013${l.tempHigh}\xB0`:"\u2014",m=Number.isFinite(Number(l.popMax))?`\u964D\u96E8 ${l.popMax}%`:"";return`
          <div class="intro-weather-day ${l.isToday?"is-today":""}">
            <span class="intro-weather-wd">${a(l.weekday||"")}</span>
            <span class="intro-weather-date">${a(l.dateLabel||l.date||"")}</span>
            ${dt(l.icon)}
            <span class="intro-weather-cond">${a(l.condition||"")}</span>
            <span class="intro-weather-temp">${a(g)}</span>
            ${m?`<span class="intro-weather-pop">${a(m)}</span>`:""}
          </div>
        `}).join("")}function Ie(){const e=u.introSummaryBody,t=u.introSummaryMeta,n=u.introSummaryToggle,s=u.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const c=i.introSummary;if(!c){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const l=c.updated_at?` \xB7 ${C(c.updated_at)}`:"";t.textContent=`${c.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${l}`}const o=Array.isArray(c.highlights)?c.highlights:[],d=Array.isArray(c.full_sections)?c.full_sections:[],r=d.length>0;s&&(s.hidden=!r),n&&(n.hidden=!r,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const p=o.length?`<ul class="intro-summary-highlights">${o.slice(0,3).map(l=>`
          <li class="intro-summary-highlight-item">
            ${P(l.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${a(l.text||l.summary||"")}</span>
          </li>`).join("")}</ul>`:"",y=r?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${d.map(l=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${P(l.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${a(l.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${a(l.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${a(c.lead_summary||"")}</p>
      ${p}
      ${y}
    `}function _e(){const e=u.introFocusList,t=u.introFocusMeta;if(!e)return;const n=typeof ge=="function"?ge(4):[];if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),!n.length){if(!i.feedsLoaded){e.innerHTML=Array.from({length:4},()=>`
          <div class="intro-focus-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
            <div class="intro-focus-skeleton-lines">
              <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
              <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
            </div>
          </div>
        `).join("");return}e.innerHTML='<div class="intro-focus-empty">\u76EE\u524D\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const s=window.TonerApp?.renderGradientCoverCardHtml,c=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(o=>{const d=o.sourceItem||o,r=o.publishedAt?C(o.publishedAt):"",p=[];r&&p.push(`<time class="story-time">${a(r)}</time>`),o.outletCount>0&&p.push(`<span class="story-gradient-tag">${o.outletCount} \u5247</span>`);const y=p.join(""),l=typeof s=="function"?s(d,o.fp,o.category||"\u7126\u9EDE",y):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${a(o.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${a(o.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${y}</div>
                </div>
                <div class="story-gradient-cover-title">${a(o.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${a(o.fp)}">
            ${l}
          </button>
        `}).join(""),oe(e),q&&(q.disconnect(),q=null),typeof c=="function"){const o=new Map;n.forEach(p=>{const y=String(p.fp||"").trim();y&&o.set(y,p)});const d=p=>{const y=p?.getAttribute("data-intro-focus-fp")||"",l=o.get(y);if(!l||p.dataset.coverRequested==="1")return;p.dataset.coverRequested="1";const g=l.sourceItem||l;c(g,y).then(m=>{if(!m||Array.isArray(m)&&!m.length)return;const w=p.querySelector(".story-gradient-cover");w&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(w,m,"",{isHero:!1})})},r=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&r.length){q=new IntersectionObserver((p,y)=>{for(const l of p)l.isIntersecting&&(y.unobserve(l.target),d(l.target))},{rootMargin:"280px 0px",threshold:0});for(const p of r)q.observe(p)}else r.forEach(d)}}function pt(){Ee(),Le(),Ie(),_e(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:We,syncNavUI:Ge,updateTabIndicator:xe,renderDashboard:Ae,renderStories:D,renderIntroDashboard:pt,renderIntroEmergencyBlock:Ee,renderIntroWeatherBlock:Le,renderIntroSummaryBlock:Ie,renderIntroFocusBlock:_e})})();
