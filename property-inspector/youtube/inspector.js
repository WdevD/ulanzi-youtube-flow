/*
 * Inspector with built-in diagnostics:
 * any error (loading or SDK related) is shown
 * in the status area, in red.
 *
 * Saving is split by channel:
 *  - action fields → sendParamFromPlugin
 *    (host persists and relays to the main
 *    service);
 *  - global fields → sendToPlugin save-global
 *    (main service writes global.json).
 */
(function () {
    'use strict';

    const status =
        document.querySelector(
            '#connection-status'
        );

    function setStatus(text, ok) {
        if (!status) {
            return;
        }

        status.textContent = text;

        status.style.color =
            ok === undefined
                ? '#aaa'
                : ok
                    ? '#6fdc8c'
                    : '#ff6b6b';
    }

    window.addEventListener(
        'error',
        (event) => {
            setStatus(
                'JS error: ' + event.message,
                false
            );
        }
    );

    try {
        main();
    } catch (error) {
        setStatus(
            'Startup failed: ' + error.message,
            false
        );

        console.error(error);
    }

    function main() {

        /* ------------------------------------------------------------ */
        /* SDK method check                                              */
        /* ------------------------------------------------------------ */

        const REQUIRED = [
            'connect',
            'onAdd',
            'onParamFromApp',
            'onSendToPropertyInspector',
            'sendParamFromPlugin',
            'sendToPlugin'
        ];

        const missing =
            REQUIRED.filter(
                (m) =>
                    typeof $UD[m] !==
                    'function'
            );

        if (missing.length) {
            setStatus(
                'SDK missing methods: ' +
                missing.join(', '),
                false
            );
        }


        /* ------------------------------------------------------------ */
        /* Connection                                                    */
        /* ------------------------------------------------------------ */

        setStatus('Connecting...', undefined);

        $UD.connect(
            window.__ACTION_UUID__ ||
            'com.ulanzi.ulanzistudio.YouTubeFlow.channel'
        );

        setStatus('Connected.', true);


        const form =
            document.querySelector(
                '#property-inspector'
            );

        if (!form) {
            throw new Error(
                'form #property-inspector not found'
            );
        }

        /*
         * Discoverability: every PI gets a
         * button that opens the authenticated
         * config GUI. The plugin knows the
         * token; users never have to handle it.
         */
        if (!document.getElementById('open-config-gui')) {
            const row = document.createElement('div');
            row.className = 'uspi-item';
            row.style.margin = '0 0 10px';

            const button = document.createElement('button');
            button.type = 'button';
            button.id = 'open-config-gui';
            button.className = 'uspi-item-value';
            button.style.width = '100%';
            button.style.cursor = 'pointer';
            button.textContent =
                (navigator.language || '')
                    .toLowerCase()
                    .startsWith('pt')
                    ? 'Abrir GUI de configuração'
                    : 'Open configuration GUI';

            button.addEventListener('click', () => {
                $UD.sendToPlugin({
                    type: 'open-config-gui'
                });
            });

            row.appendChild(button);
            form.insertBefore(row, form.firstChild);
        }

        /* ------------------------------------------------------------ */
        /* Basic / advanced visibility                                   */
        /* ------------------------------------------------------------ */

        const ADVANCED_FIELDS = new Set([
            'activeHours',
            'activeDays',
            'dynamicWindows',
            'windowIntervalMin',
            'shortsMaxMinutes',
            'ignoreKeywords',
            'playbackSpeed',
            'videoQuality',
            'autoLike',
            'autoFullscreen',
            'browser',
            'idleSeconds',
            'navMode',
            'livePriorityImage',
            'livePriorityOpen',
            'checkLive',
            'showCount',
            'thumbMinutes',
            'defVideoCount',
            'defWatchedDays',
            'defRefreshMinutes',
            'defIgnoreShorts',
            'defCheckLive',
            'hubButtonImage',
            'hubKnobPress',
            'hubIdleImage',
            'hubIdleTitle'
        ]);

        const MAC_ONLY_FIELDS = new Set([
            'videoQuality',
            'autoLike',
            'globalSafariWindow'
        ]);

        const isMacHost =
            /Mac/i.test(
                navigator.platform ||
                    navigator.userAgent ||
                    ''
            );

        const isPortuguese =
            (navigator.language || '')
                .toLowerCase()
                .startsWith('pt');

        const ADVANCED_KEY = 'ytflow-show-advanced';
        let showAdvanced = false;

        try {
            showAdvanced =
                localStorage.getItem(ADVANCED_KEY) === '1';
        } catch (_) {}

        function setFieldVisible(name, visible) {
            const controls = form.querySelectorAll(
                `[name="${name}"]`
            );

            if (!controls.length) {
                return;
            }

            const item = controls[0].closest(
                '.uspi-item'
            );

            if (!item) {
                return;
            }

            item.hidden = !visible;
            item.style.display = visible ? '' : 'none';

            /*
             * The help block is a sibling of the
             * .uspi-item, not inside it.
             */
            let next = item.nextElementSibling;

            while (
                next &&
                next.classList.contains('uspi-info')
            ) {
                next.hidden = !visible;
                next.style.display = visible ? '' : 'none';
                next = next.nextElementSibling;
            }
        }

        function applyFieldVisibility() {
            const names = new Set([
                ...ADVANCED_FIELDS,
                ...MAC_ONLY_FIELDS
            ]);

            names.forEach((name) => {
                const macOnly =
                    MAC_ONLY_FIELDS.has(name);
                const advanced =
                    ADVANCED_FIELDS.has(name);
                const allowed =
                    isMacHost || !macOnly;

                setFieldVisible(
                    name,
                    allowed &&
                        (!advanced || showAdvanced)
                );
            });

            if (!isMacHost) {
                form
                    .querySelectorAll(
                        'option[value="safari"]'
                    )
                    .forEach((option) => {
                        option.hidden = true;
                    });
            }
        }

        if (!document.getElementById('toggle-advanced')) {
            const row = document.createElement('div');
            row.className = 'uspi-item';
            row.id = 'advanced-row';
            row.style.margin = '0 0 10px';
            row.style.display = 'flex';
            row.style.alignItems = 'center';
            row.style.gap = '6px';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.id = 'toggle-advanced';
            checkbox.checked = showAdvanced;

            const label = document.createElement('label');
            label.htmlFor = 'toggle-advanced';
            label.style.fontSize = '12px';
            label.style.cursor = 'pointer';
            label.textContent = isPortuguese
                ? 'Mostrar opções avançadas'
                : 'Show advanced options';

            checkbox.addEventListener(
                'change',
                () => {
                    showAdvanced = checkbox.checked;

                    try {
                        localStorage.setItem(
                            ADVANCED_KEY,
                            showAdvanced ? '1' : '0'
                        );
                    } catch (_) {}

                    applyFieldVisibility();
                }
            );

            row.appendChild(checkbox);
            row.appendChild(label);
            form.insertBefore(row, form.firstChild);

            if (!isMacHost) {
                const note = document.createElement('div');
                note.style.margin = '0 0 10px';
                note.style.fontSize = '11px';
                note.style.color = '#c9a227';
                note.textContent = isPortuguese
                    ? 'Windows: velocidade e fullscreen funcionam; qualidade e auto-like são exclusivos do macOS.'
                    : 'Windows: speed and fullscreen work; quality and auto-like are macOS-only.';

                form.insertBefore(
                    note,
                    row.nextSibling
                );
            }
        }

        applyFieldVisibility();

        /* ------------------------------------------------------------ */
        /* Fields                                                        */
        /* ------------------------------------------------------------ */

        const ACTION_FIELDS = [
            'hubChannels',
            'hubPress',
            'hubIdleImage',
            'hubIdleTitle',
            'hubKnobPress',
            'hubButtonImage',
            'hubIcon',
            'idleSeconds',
            'defVideoCount',
            'defWatchedDays',
            'defRefreshMinutes',
            'defIgnoreShorts',
            'defCheckLive',
            'channelId',
            'apiKey',
            'refreshMinutes',
            'activeHours',
            'activeDays',
            'dynamicWindows',
            'windowIntervalMin',
            'videoCount',
            'ignoreShorts',
            'shortsMaxMinutes',
            'ignoreKeywords',
            'liveUrl',
            'idleTitle',
            'thumbMinutes',
            'playbackSpeed',
            'videoQuality',
            'autoLike',
            'autoFullscreen',
            'watchedDays',
            'displayMode',
            'navMode',
            'showCount',
            'livePriorityImage',
            'livePriorityOpen',
            'checkLive',
            'pressAction',
            'browser'
        ];

        /*
         * Channel-editor fields, prefilled
         * from the DB when the channel already
         * exists (blank = not registered yet).
         */
        const CHANNEL_CONFIG_FIELDS = [
            'apiKey',
            'refreshMinutes',
            'activeHours',
            'activeDays',
            'dynamicWindows',
            'windowIntervalMin',
            'videoCount',
            'watchedDays',
            'ignoreShorts',
            'shortsMaxMinutes',
            'ignoreKeywords',
            'checkLive',
            'displayMode',
            'pressAction',
            'livePriorityImage',
            'livePriorityOpen',
            'showCount',
            'navMode',
            'idleSeconds',
            'playbackSpeed',
            'videoQuality',
            'autoLike',
            'autoFullscreen',
            'browser'
        ];

        const IS_HUB =
            (window.__ACTION_UUID__ || '')
                .endsWith('.hub');

        const IS_LIVE =
            (window.__ACTION_UUID__ || '')
                .endsWith('.live');

        /*
         * Live-editor fields, prefilled from
         * the DB when the live already exists.
         */
        const LIVE_CONFIG_FIELDS = [
            'liveUrl',
            'idleTitle',
            'thumbMinutes',
            'videoQuality',
            'autoFullscreen',
            'browser'
        ];

        function requestChannelConfig() {
            if (IS_HUB) {
                return;
            }

            const channelId =
                readField('channelId');

            if (!channelId) {
                return;
            }

            $UD.sendToPlugin({
                type: 'request-channel',
                channelId
            });
        }

        function requestLiveConfig() {
            if (!IS_LIVE) {
                return;
            }

            const liveUrl =
                readField('liveUrl');

            if (!liveUrl) {
                return;
            }

            $UD.sendToPlugin({
                type: 'request-live',
                liveUrl
            });
        }

        function applyChannelConfig(
            message
        ) {
            if (
                message.exists &&
                message.config
            ) {
                for (
                    const name of
                    CHANNEL_CONFIG_FIELDS
                ) {
                    if (
                        message.config[
                            name
                        ] !== undefined
                    ) {
                        writeField(
                            name,
                            message.config[
                                name
                            ]
                        );
                    }
                }

                setApiKeyPlaceholder(
                    'apiKey',
                    message.config.apiKeySet === true
                );

                if (message.lastError) {
                    setStatus(
                        'Loaded — last error: ' +
                        message.lastError,
                        false
                    );
                } else {
                    const fetched =
                        message.lastFetch
                            ? new Date(
                                  message.lastFetch
                              ).toLocaleTimeString(
                                  'en-GB'
                              )
                            : 'never';

                    setStatus(
                        'Loaded (' +
                        String(
                            message.unwatchedCount || 0
                        ) +
                        ' new • ' +
                        String(
                            message.videosCount || 0
                        ) +
                        ' videos • refreshed ' +
                        fetched +
                        ' • ' +
                        String(
                            message.managedBy || '?'
                        ) +
                        ' • key ' +
                        String(
                            message.recordKey || '?'
                        ).slice(0, 12) +
                        ' • avatar ' +
                        (message.avatarUrl
                            ? 'yes'
                            : 'NO') +
                        ' • ' +
                        String(
                            message.displayMode || '?'
                        ) +
                        '→' +
                        String(
                            message.displayTarget || '?'
                        ) +
                        (
                            message.lastRenderError
                                ? ' • ERROR: ' +
                                  message.lastRenderError
                                : ''
                        ) +
                        ' • bound ' +
                        (
                            message.bound
                                ? 'yes'
                                : 'NO'
                        ) +
                        ' • interval ' +
                        (
                            message.refreshAuto
                                ? 'auto'
                                : 'manual'
                        ) +
                        (
                            message.learned
                                ? ' • ' +
                                  message.learned
                                : ''
                        ) +
                        ' • timer ' +
                        (
                            message.timerActive
                                ? 'on'
                                : 'OFF'
                        ) +
                        ' • fails ' +
                        String(
                            message.failCount || 0
                        ) +
                        ')',
                        message.lastRenderError ||
                        message.bound === false
                            ? false
                            : true
                    );
                }

                return;
            }

            /*
             * Unknown channel: blank fields —
             * the user sees it needs to be
             * configured (first save registers
             * it in the DB).
             */
            for (
                const name of
                CHANNEL_CONFIG_FIELDS
            ) {
                writeField(name, '');
            }

            setStatus(
                'Not registered (lookup "' +
                String(
                    message.channelId
                ) +
                '" • ' +
                String(
                    message.dbSize || 0
                ) +
                ' record(s): ' +
                (
                    message.dbKeys || []
                ).join(', ') +
                ')',
                false
            );
        }

        function applyLiveConfig(
            message
        ) {
            if (
                message.exists &&
                message.config
            ) {
                for (
                    const name of
                    LIVE_CONFIG_FIELDS
                ) {
                    if (
                        message.config[
                            name
                        ] !== undefined
                    ) {
                        writeField(
                            name,
                            message.config[
                                name
                            ]
                        );
                    }
                }

                const fetched =
                    message.lastFetch
                        ? new Date(
                              message.lastFetch
                          ).toLocaleTimeString(
                              'en-GB'
                          )
                        : 'never';

                setStatus(
                    'Loaded (' +
                    String(
                        message.videoId || '?'
                    ) +
                    ' • ' +
                    (
                        message.isOffline
                            ? 'OFFLINE'
                            : 'live'
                    ) +
                    ' • refreshed ' +
                    fetched +
                    (
                        message.lastError
                            ? ' • ERROR: ' +
                              message.lastError
                            : ''
                    ) +
                    ')',
                    message.lastError
                        ? false
                        : true
                );

                return;
            }

            for (
                const name of
                LIVE_CONFIG_FIELDS
            ) {
                writeField(name, '');
            }

            setStatus(
                'Not registered (lookup "' +
                String(
                    message.liveUrl
                ) +
                '")',
                false
            );
        }

        const GLOBAL_FIELDS = [
            'globalApiKey',
            'globalBrowser',
            'globalSafariWindow',
            'globalHours',
            'globalDays',
            'globalAvatarDays',
            'globalVideoCount',
            'globalWatchedDays',
            'globalLiveOffline'
        ];

        /*
         * Timestamp of the last global field edit.
         * A 'global-settings' push that arrives
         * right after our own save is just an
         * ACK — applying it could clobber the
         * user's fresh selection with stale
         * data (observed as the selection
         * "blinking" and not sticking).
         */
        let globalEditedAt = 0;


        function setApiKeyPlaceholder(name, hasKey) {
            const el = form.elements[name];

            if (!el) {
                return;
            }

            el.placeholder = hasKey
                ? '•••••••• (set — leave blank to keep)'
                : 'AIza...';
        }

        function readField(name) {
            const el = form.elements[name];

            if (!el) {
                return undefined;
            }

            if (
                typeof RadioNodeList !==
                    'undefined' &&
                el instanceof RadioNodeList
            ) {
                return [...el]
                    .filter((i) => i.checked)
                    .map((i) => i.value)
                    .join(',');
            }

            if (el.multiple) {
                return [...el.selectedOptions]
                    .map((o) => o.value)
                    .join(',');
            }

            if (el.type === 'checkbox') {
                return el.checked;
            }

            return el.value;
        }


        function writeField(name, value) {
            const el = form.elements[name];

            if (!el) {
                return;
            }

            if (
                typeof RadioNodeList !==
                    'undefined' &&
                el instanceof RadioNodeList
            ) {
                const selected = new Set(
                    String(value || '')
                        .split(',')
                        .map((v) => v.trim())
                );

                for (const input of el) {
                    input.checked =
                        selected.has(
                            input.value
                        );
                }

                return;
            }

            if (el.multiple) {
                const selected = new Set(
                    String(value || '')
                        .split(',')
                        .map((v) => v.trim())
                );

                for (
                    const option of el.options
                ) {
                    option.selected =
                        selected.has(
                            option.value
                        );
                }

                return;
            }

            if (el.type === 'checkbox') {
                el.checked =
                    value === true ||
                    value === 'true';
                return;
            }

            if (
                value !== undefined &&
                value !== null
            ) {
                el.value = value;
            }
        }


        /*
         * Action fields only. Globals do NOT
         * travel here — they have a dedicated
         * channel (sendToPlugin save-global), so
         * an empty form can never wipe
         * global.json.
         */
        function readActionParams() {
            const params = {};

            for (const name of ACTION_FIELDS) {
                const value =
                    readField(name);

                if (value !== undefined) {
                    params[name] = value;
                }
            }

            return params;
        }


        function readGlobalParams() {
            const params = {
                browser:
                    readField('globalBrowser') ||
                    'system',
                safariWindow:
                    readField('globalSafariWindow') ||
                    'active',
                hours:
                    readField('globalHours') ||
                    '',
                days:
                    readField('globalDays') ||
                    '',
                avatarDays:
                    readField('globalAvatarDays') ||
                    '7',
                videoCount:
                    readField('globalVideoCount') ||
                    '10',
                watchedDays:
                    readField('globalWatchedDays') ||
                    '7',
                liveOffline:
                    readField('globalLiveOffline') ||
                    'Offline'
            };

            /*
             * Only send the key when the user
             * actually types a new one; a blank
             * field means "keep the stored key".
             */
            const apiKey = readField('globalApiKey');

            if (
                apiKey !== undefined &&
                String(apiKey).trim()
            ) {
                params.apiKey = String(apiKey).trim();
            }

            return params;
        }


        /* ------------------------------------------------------------ */
        /* Populating the fields                                         */
        /* ------------------------------------------------------------ */

        function applyParam(param) {
            if (!param) {
                return;
            }

            for (const name of ACTION_FIELDS) {
                /*
                 * The hub icon lives in the
                 * plugin DB (the host may store
                 * it empty) — never clear the
                 * field from params; it is
                 * restored via request-hub-icon.
                 */
                if (
                    name === 'apiKey'
                ) {
                    /*
                     * Keys are never sent back from
                     * the plugin; the field stays
                     * blank with a "set" placeholder.
                     */
                    continue;
                }

                if (
                    name === 'hubIcon' &&
                    !param[name]
                ) {
                    continue;
                }

                if (
                    param[name] !== undefined
                ) {
                    writeField(
                        name,
                        param[name]
                    );
                }
            }

            if (
                param.globalApiKey !== undefined
            ) {
                /*
                 * Legacy host params may still
                 * carry the key; never write it
                 * into the DOM.
                 */
                setApiKeyPlaceholder(
                    'globalApiKey',
                    Boolean(param.globalApiKey)
                );
            }

            if (
                param.globalBrowser !== undefined
            ) {
                writeField(
                    'globalBrowser',
                    param.globalBrowser
                );
            }

            if (
                param.globalSafariWindow !== undefined
            ) {
                writeField(
                    'globalSafariWindow',
                    param.globalSafariWindow
                );
            }
        }


        function applyGlobalSettings(
            settings
        ) {
            if (!settings) {
                return;
            }

            writeField(
                'globalApiKey',
                ''
            );

            setApiKeyPlaceholder(
                'globalApiKey',
                settings.apiKeySet === true
            );

            writeField(
                'globalBrowser',
                settings.browser || 'system'
            );

            writeField(
                'globalSafariWindow',
                settings.safariWindow || 'active'
            );

            writeField(
                'globalHours',
                settings.hours || ''
            );

            writeField(
                'globalDays',
                settings.days || ''
            );

            writeField(
                'globalAvatarDays',
                settings.avatarDays || '7'
            );

            writeField(
                'globalVideoCount',
                settings.videoCount || '10'
            );

            writeField(
                'globalWatchedDays',
                settings.watchedDays || '7'
            );

            writeField(
                'globalLiveOffline',
                settings.liveOffline || 'Offline'
            );
        }


        $UD.onAdd((message) => {

            console.log(
                '[YouTube Flow] onAdd',
                message
            );

            applyParam(message.param);

            setStatus(
                'Action loaded.',
                true
            );

            refreshIconPreview();

            $UD.sendToPlugin({
                type: 'request-global'
            });

            if (IS_HUB) {
                $UD.sendToPlugin({
                    type: 'request-hub-icon'
                });
            }

            requestChannelConfig();
            requestLiveConfig();

        });


        $UD.onParamFromApp((message) => {

            console.log(
                '[YouTube Flow] onParamFromApp',
                message
            );

            applyParam(message.param);

            refreshIconPreview();

            $UD.sendToPlugin({
                type: 'request-global'
            });

            if (IS_HUB) {
                $UD.sendToPlugin({
                    type: 'request-hub-icon'
                });
            }

            requestChannelConfig();
            requestLiveConfig();

        });


        /*
         * Respostas do serviço principal.
         * ATENÇÃO: mensagens main → PI chegam
         * embrulhadas em message.payload (mesmo
         * formato das mensagens PI → main) —
         * por isso o unwrap abaixo, que aceita
         * message.type no topo OU em payload/
         * param/data.
         */
        function unwrapMessage(message) {
            if (!message) {
                return null;
            }

            if (message.type) {
                return message;
            }

            return (
                message.payload ||
                message.param ||
                message.data ||
                null
            );
        }


        $UD.onSendToPropertyInspector(
            (rawMessage) => {

                console.log(
                    '[YouTube Flow] reply (raw):',
                    rawMessage
                );

                const message =
                    unwrapMessage(
                        rawMessage
                    );

                if (
                    message &&
                    message.type ===
                    'hub-icon'
                ) {
                    if (
                        typeof message.value ===
                            'string' &&
                        message.value
                    ) {
                        writeField(
                            'hubIcon',
                            message.value
                        );

                        refreshIconPreview();
                    }

                    return;
                }

                if (
                    message &&
                    message.type ===
                    'hub-settings'
                ) {
                    const v =
                        message.value || {};

                    for (const name of Object.keys(
                        v
                    )) {
                        writeField(
                            name,
                            v[name]
                        );
                    }

                    refreshIconPreview();

                    /*
                     * Echo back so the host param
                     * store converges with the
                     * plugin DB — a later PI save
                     * can never clobber values
                     * edited in the web GUI.
                     */
                    $UD.sendParamFromPlugin(
                        readActionParams()
                    );

                    setStatus(
                        '✓ Synced (GUI).',
                        true
                    );

                    return;
                }

                if (
                    message &&
                    message.type ===
                    'channel-config'
                ) {
                    applyChannelConfig(
                        message
                    );
                    return;
                }

                if (
                    message &&
                    message.type ===
                    'live-config'
                ) {
                    applyLiveConfig(
                        message
                    );
                    return;
                }

                if (
                    message &&
                    message.type ===
                    'global-settings'
                ) {
                    /*
                     * Skip ACKs of our own edit
                     * (avoids stale-data clobber).
                     */
                    if (
                        Date.now() -
                            globalEditedAt <
                        1500
                    ) {
                        setStatus(
                            '✓ Global saved.',
                            true
                        );

                        return;
                    }

                    applyGlobalSettings(
                        message.settings
                    );

                    setStatus(
                        'Globals loaded: avatar ' +
                        String(
                            message.settings &&
                            message.settings.avatarDays
                                ? message.settings.avatarDays
                                : '7'
                        ) +
                        'd • browser ' +
                        String(
                            message.settings &&
                            message.settings.browser
                                ? message.settings.browser
                                : '?'
                        ),
                        true
                    );
                }

            }
        );


        /* ------------------------------------------------------------ */
        /* Form changes                                                  */
        /* ------------------------------------------------------------ */

        /*
         * Hub fallback image: file input →
         * downscale to 128px JPEG → hidden
         * data-URL field → normal save flow.
         */
        const iconFile =
            form.elements['hubIconFile'];

        const iconHidden =
            form.elements['hubIcon'];

        const iconPreview =
            document.getElementById(
                'hubIconPreview'
            );

        const iconClear =
            document.getElementById(
                'hubIconClear'
            );

        function refreshIconPreview() {
            if (!iconPreview) {
                return;
            }

            const value =
                readField('hubIcon') || '';

            if (value) {
                iconPreview.src = value;
                iconPreview.style.display =
                    'block';

                if (iconClear) {
                    iconClear.style.display =
                        'inline';
                }
            } else {
                iconPreview.style.display =
                    'none';

                if (iconClear) {
                    iconClear.style.display =
                        'none';
                }
            }
        }

        if (iconFile && iconHidden) {
            iconFile.addEventListener(
                'change',
                () => {
                    const file =
                        iconFile.files &&
                        iconFile.files[0];

                    if (!file) {
                        return;
                    }

                    const reader =
                        new FileReader();

                    reader.onload = () => {
                        const img =
                            new Image();

                        img.onload = () => {
                            const MAX = 128;

                            const scale =
                                Math.min(
                                    1,
                                    MAX /
                                        Math.max(
                                            img.width,
                                            img.height
                                        )
                                );

                            const canvas =
                                document.createElement(
                                    'canvas'
                                );

                            canvas.width =
                                Math.max(
                                    1,
                                    Math.round(
                                        img.width *
                                            scale
                                    )
                                );

                            canvas.height =
                                Math.max(
                                    1,
                                    Math.round(
                                        img.height *
                                            scale
                                    )
                                );

                            canvas
                                .getContext('2d')
                                .drawImage(
                                    img,
                                    0,
                                    0,
                                    canvas.width,
                                    canvas.height
                                );

                            iconHidden.value =
                                canvas.toDataURL(
                                    'image/jpeg',
                                    0.85
                                );

                            refreshIconPreview();

                            iconHidden.dispatchEvent(
                                new Event(
                                    'change',
                                    {
                                        bubbles: true
                                    }
                                )
                            );
                        };

                        img.src = String(
                            reader.result
                        );
                    };

                    reader.readAsDataURL(file);
                }
            );

            if (iconClear) {
                iconClear.addEventListener(
                    'click',
                    () => {
                        iconHidden.value = '';
                        iconFile.value = '';
                        refreshIconPreview();

                        iconHidden.dispatchEvent(
                            new Event(
                                'change',
                                {
                                    bubbles: true
                                }
                            )
                        );
                    }
                );
            }
        }
        /* fim do loader de imagem */

        form.addEventListener(
            'change',
            (event) => {

                const name =
                    event.target.name;

                const isGlobal =
                    GLOBAL_FIELDS.includes(
                        name
                    );


                if (isGlobal) {
                    globalEditedAt = Date.now();

                    /*
                     * Globals via the dedicated
                     * channel — never mixed with
                     * action params.
                     */
                    $UD.sendToPlugin({
                        type: 'save-global',
                        settings:
                            readGlobalParams()
                    });

                    setStatus(
                        '✓ Global saved (' +
                        name +
                        ')',
                        true
                    );

                    return;
                }


                /*
                 * DELTA save: only the changed
                 * field travels (+ channelId for
                 * context). Fields the user did
                 * NOT touch keep their database
                 * values — this is what lets the
                 * plugin distinguish a real edit
                 * (e.g. Refresh min -> manual)
                 * from a field that merely came
                 * along with an unrelated save.
                 */
                const params = {};

                if (!IS_HUB) {
                    params.channelId =
                        readField('channelId') ||
                        '';
                }

                const changedValue =
                    readField(name);

                if (
                    changedValue !== undefined
                ) {
                    params[name] =
                        changedValue;
                }

                console.log(
                    '[YouTube Flow] delta:',
                    params
                );

                $UD.sendParamFromPlugin(
                    params
                );

                setStatus(
                    '✓ Saved (' +
                    name +
                    ')',
                    true
                );

                if (name === 'channelId') {
                    requestChannelConfig();
                }

            }
        );

    }
})();
