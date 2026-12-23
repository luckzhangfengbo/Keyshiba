fn main() {
    println!("cargo:rerun-if-env-changed=KEYSHIBA_YY_THUNKS_OBJ");
    println!("cargo:rerun-if-env-changed=KEYSHIBA_VC_LTL_LIB");
    println!("cargo:rerun-if-env-changed=KEYSHIBA_WIN7_OLE32_SHIM_OBJ");
    #[cfg(feature = "win7")]
    {
        if let Ok(vc_ltl) = std::env::var("KEYSHIBA_VC_LTL_LIB") {
            let trimmed = vc_ltl.trim();
            if !trimmed.is_empty() {
                println!("cargo:rustc-link-search=native={}", trimmed);
            }
        }
        if let Ok(shim) = std::env::var("KEYSHIBA_WIN7_OLE32_SHIM_OBJ") {
            for part in shim.split(';') {
                let trimmed = part.trim();
                if !trimmed.is_empty() {
                    println!("cargo:rustc-link-arg-bin=KeyShiba={}", trimmed);
                }
            }
        }
        if let Ok(obj) = std::env::var("KEYSHIBA_YY_THUNKS_OBJ") {
            let trimmed = obj.trim();
            if !trimmed.is_empty() {
                println!("cargo:rustc-link-arg-bin=KeyShiba={}", trimmed);
                println!("cargo:rustc-link-arg-bin=KeyShiba=/SUBSYSTEM:WINDOWS,6.01");
            }
        }
    }
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=native/trackpad.c");
        println!("cargo:rerun-if-changed=native/modifier_mapping.c");
        cc::Build::new()
            .file("native/modifier_mapping.c")
            .file("native/trackpad.c")
            .compile("keyshiba_trackpad");
        println!("cargo:rustc-link-lib=framework=CoreFoundation");
    }
    // 所有自定义命令都从本地上下文调用（工坊已改为网页版，不再随应用打包）。这里声明全部命令，
    // 确保 allow-* 权限可用，并避免 filter_unused_commands 把未声明的本地命令从
    // handler 中裁掉。
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "load_local_whale_avatar",
                "debug_log_active",
                "get_debug_log_path",
                "append_debug_log",
                "get_settings",
                "trackpad_unavailable",
                "get_resolved_locale",
                "trim_idle_memory",
                "get_cats",
                "delete_cat",
                "import_kspet",
                "import_kspet_file",
                "apply_workshop_cat",
                "save_accessory_png",
                "save_workshop_download",
                "load_accessory_png",
                "get_game_active",
                "get_gpu_eco_active",
                "get_tablet_active",
                "get_gamepad_active",
                "get_admin_status",
                "diagnose_macos_input",
                "restart_as_admin",
                "get_mcp_config",
                "get_agent_hooks_config",
                "get_obs_url",
                "broadcast_pet_interaction",
                "trigger_pet_emotion",
                "get_app_version",
                "update_settings",
                "set_autostart_mode",
                "open_context_menu",
                "close_context_menu",
                "get_pet_runtime_status",
                "set_pet_visible_from_menu",
                "toggle_pause_guard_from_menu",
                "get_display_selector_state",
                "select_display_from_menu",
                "close_live_capture_window",
                "open_tail_picker_from_menu",
                "open_workshop_site",
                "cursor_pet_get_config",
                "cursor_pet_set_config",
                "cursor_pet_import_sheet",
                "cursor_pet_read_asset",
                "cursor_pet_list_assets",
                "cursor_pet_overlay_ready",
                "cursor_skin_status",
                "cursor_skin_apply",
                "cursor_skin_restore",
                "start_treat_feed_from_menu",
                "set_treat_active",
                "set_fishing_active",
                "sync_fishing_state",
                "get_fishing_state",
                "fishing_command_from_menu",
                "record_treat_fed",
                "preview_scale",
                "preview_opacity",
                "preview_sound_volume",
                "set_menu_open",
                "set_tail_picker_bounds",
                "save_tail_picker_selection",
                "set_dragging",
                "set_peek_edge",
                "sync_peek_edge_after_drag",
                "start_pet_drag",
                "wait_linux_drag_end",
                "set_update_banner_open",
                "is_win7_ulw_mode",
                "win7_present_frame",
                "win7_sync_overlay",
                "save_window_pos",
                "reset_position",
                "create_desktop_shortcut",
                "get_cached_update_info",
                "check_for_update",
                "install_update",
                "open_release_page",
                "begin_handover_stage",
                "end_handover_stage",
                "set_agent_bubble_headroom",
                "get_pause_hotkey_status",
                "quit_app",
            ]),
        ),
    )
    .expect("failed to build tauri app manifest")
}
