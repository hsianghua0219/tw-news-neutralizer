    persisted = persist_pipeline_outputs(
        stage1_report=stage1_report if run_stage1 else None,
        stage2_report=stage2_report,
        docs_dir=args.docs_dir,
        slot=run_label,
        run_dt=run_dt,
    )
    if stage2_report is not None:
        stage2_report.update(persisted)

    articles_for_topic = (stage2_report or {}).get("articles") or []
    topic_report: dict[str, Any] | None = None
    if args.full and not args.skip_topic:
        topic_report = run_topic_tracker(
            events=events_for_downstream,
            articles=articles_for_topic,
            topics_file=topics_file,
            model=args.model,
            prompt_file=args.topic_prompt_file,
            run_dt=run_dt,
            max_retries=args.max_retries,
        )

    log_file = persist_pipeline_log(
        run_dt=run_dt,
        slot=run_label,
        mode_label="full" if args.full else ("digest" if run_stage1 else "neutralize"),
        collected=collected,
        stage1_report=stage1_report,
        stage2_report=stage2_report,
        phenomenon_report=topic_report,
        log_dir=args.log_dir,
    )

    s1_tokens = int((((stage1_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    s2_tokens = int((((stage2_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    tp_tokens = int((((topic_report or {}).get("usage") or {}).get("total_tokens")) or 0)
    updated_file = persisted.get("edition_file") or persisted.get("digest_file") or ""
    print(
        f"=== 完成｜更新檔案：{updated_file}｜"
        f"摘要：{persisted.get('digest_saved_count', 0)} 篇｜正刊：{persisted.get('edition_saved_count', 0)} 篇｜"
        f"議題狀態：{(topic_report or {}).get('status', 'skipped')}｜"
        f"日誌：{log_file}｜Tokens：{s1_tokens + s2_tokens + tp_tokens} ==="
    )