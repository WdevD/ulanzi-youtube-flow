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
            row.className =
                'uspi-item uspi-item-action';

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

        const GLOBAL_FIELD_SET =
            new Set(GLOBAL_FIELDS);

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

        const ADVANCED_KEY = 'ytflow-advanced-open';

        function markWideItems() {
            form.querySelectorAll('.uspi-item').forEach(
                (item) => {
                    if (item.querySelector('textarea')) {
                        item.classList.add('uspi-item-wide');
                    }

                    if (
                        item.querySelector('input[type="file"]') ||
                        item.querySelectorAll(
                            'input:not([type="hidden"]), select, textarea'
                        ).length > 1
                    ) {
                        item.classList.add('uspi-item-stack');
                    }
                }
            );
        }

        function groupGlobalFields() {
            const globalItems = [
                ...form.querySelectorAll('.uspi-item')
            ].filter((item) => {
                const control = item.querySelector('[name]');
                return (
                    control &&
                    GLOBAL_FIELD_SET.has(control.name)
                );
            });

            if (!globalItems.length) {
                return;
            }

            const details =
                document.createElement('details');
            details.id = 'global-section';

            const summary =
                document.createElement('summary');
            summary.style.cursor = 'pointer';
            details.appendChild(summary);

            const body = document.createElement('div');
            body.className = 'pi-details-body';
            details.appendChild(body);

            globalItems.forEach((item) => {
                const nodes = [item];
                let next = item.nextElementSibling;

                while (
                    next &&
                    next.classList.contains('uspi-info')
                ) {
                    nodes.push(next);
                    next = next.nextElementSibling;
                }

                const control =
                    item.querySelector('[name]');
                const hiddenOnThisHost =
                    !isMacHost &&
                    control &&
                    control.name === 'globalSafariWindow';

                nodes.forEach((node) => {
                    if (hiddenOnThisHost) {
                        node.style.display = 'none';
                    }

                    body.appendChild(node);
                });
            });

            const status =
                document.getElementById(
                    'connection-status'
                );

            if (status && status.parentNode === form) {
                form.insertBefore(details, status);
            } else {
                form.appendChild(details);
            }

            const KEY = 'ytflow-global-open';

            try {
                details.open =
                    localStorage.getItem(KEY) === '1';
            } catch (_) {}

            details.addEventListener('toggle', () => {
                try {
                    localStorage.setItem(
                        KEY,
                        details.open ? '1' : '0'
                    );
                } catch (_) {}
            });

            const keyInput = form.elements['globalApiKey'];
            const base = isPortuguese
                ? 'Configurações globais'
                : 'Global settings';
            const missingText = isPortuguese
                ? ' — API key em falta'
                : ' — API key missing';

            function updateSummary() {
                const typed = keyInput
                    ? String(keyInput.value || '').trim()
                    : '';
                const state = keyInput
                    ? keyInput.dataset.hasKey
                    : undefined;
                const missing =
                    state === '0' && !typed;

                summary.textContent =
                    base + (missing ? missingText : '');
                summary.classList.toggle(
                    'pi-details-warning',
                    missing
                );

                if (missing) {
                    try {
                        if (
                            localStorage.getItem(KEY) ===
                            null
                        ) {
                            details.open = true;
                        }
                    } catch (_) {}
                }
            }

            if (keyInput) {
                keyInput.addEventListener(
                    'input',
                    updateSummary
                );
                keyInput.addEventListener(
                    'change',
                    updateSummary
                );
                keyInput.addEventListener(
                    'ytflow-apikey-state',
                    updateSummary
                );
            }

            updateSummary();
            setTimeout(updateSummary, 800);
        }

        /*
         * Move advanced fields into a native
         * <details> section. Native details are
         * reliable in every Studio webview and
         * avoid fighting the uspi.css display
         * rules.
         */
        function groupAdvancedFields() {
            const all = [
                ...form.querySelectorAll('.uspi-item')
            ];

            const advanced = all.filter((item) => {
                const control =
                    item.querySelector('[name]');

                return (
                    control &&
                    ADVANCED_FIELDS.has(control.name)
                );
            });

            if (!advanced.length) {
                return;
            }

            const details =
                document.createElement('details');
            details.id = 'advanced-section';
            details.style.margin = '12px 0';

            const summary =
                document.createElement('summary');
            summary.style.cursor = 'pointer';
            summary.style.fontSize = '12px';
            summary.textContent = isPortuguese
                ? 'Opções avançadas'
                : 'Advanced options';
            details.appendChild(summary);

            const body = document.createElement('div');
            details.appendChild(body);

            if (!isMacHost) {
                const note = document.createElement('p');
                note.style.fontSize = '11px';
                note.style.color = '#c9a227';
                note.textContent = isPortuguese
                    ? 'Windows: velocidade e fullscreen funcionam; qualidade e auto-like são exclusivos do macOS.'
                    : 'Windows: speed and fullscreen work; quality and auto-like are macOS-only.';
                body.appendChild(note);
            }

            advanced.forEach((item) => {
                const nodes = [item];
                let next = item.nextElementSibling;

                while (
                    next &&
                    next.classList.contains('uspi-info')
                ) {
                    nodes.push(next);
                    next = next.nextElementSibling;
                }

                const control =
                    item.querySelector('[name]');
                const hiddenOnThisHost =
                    !isMacHost &&
                    control &&
                    MAC_ONLY_FIELDS.has(control.name);

                nodes.forEach((node) => {
                    if (hiddenOnThisHost) {
                        node.style.display = 'none';
                    }

                    body.appendChild(node);
                });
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

            const status =
                document.getElementById(
                    'connection-status'
                );

            if (status && status.parentNode === form) {
                form.insertBefore(details, status);
            } else {
                form.appendChild(details);
            }

            try {
                details.open =
                    localStorage.getItem(
                        ADVANCED_KEY
                    ) === '1';
            } catch (_) {}

            details.addEventListener('toggle', () => {
                try {
                    localStorage.setItem(
                        ADVANCED_KEY,
                        details.open ? '1' : '0'
                    );
                } catch (_) {}
            });
        }

        function labelPiControls() {
            let sequence = 0;

            form
                .querySelectorAll('.uspi-item')
                .forEach((item) => {
                    const label =
                        item.querySelector(
                            '.uspi-item-label'
                        );
                    const control =
                        item.querySelector(
                            'input[name], select[name], textarea[name]'
                        );

                    if (!label || !control) {
                        return;
                    }

                    if (!label.id) {
                        label.id =
                            'pi-label-' +
                            (++sequence);
                    }

                    control.setAttribute(
                        'aria-labelledby',
                        label.id
                    );
                });

            const iconClear =
                document.getElementById(
                    'hubIconClear'
                );

            if (iconClear) {
                iconClear.tabIndex = 0;
                iconClear.setAttribute(
                    'role',
                    'button'
                );
                iconClear.addEventListener(
                    'keydown',
                    (event) => {
                        if (
                            event.key === 'Enter' ||
                            event.key === ' '
                        ) {
                            event.preventDefault();
                            iconClear.click();
                        }
                    }
                );
            }
        }

        markWideItems();
        groupAdvancedFields();
        groupGlobalFields();
        labelPiControls();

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

        /* ------------------------------------------------------------ */
        /* Inline validation                                             */
        /* ------------------------------------------------------------ */

        const NUMERIC_RULES = {
            refreshMinutes: { min: 1 },
            windowIntervalMin: { min: 1 },
            videoCount: {
                min: 1,
                max: 50,
                allowEmpty: true
            },
            watchedDays: { min: 0, allowEmpty: true },
            shortsMaxMinutes: { min: 0 },
            playbackSpeed: { min: 0.25, max: 2 },
            idleSeconds: { min: 0 },
            thumbMinutes: { min: 1 },
            defVideoCount: { min: 1, max: 50 },
            defWatchedDays: { min: 0 },
            defRefreshMinutes: { min: 1 },
            globalAvatarDays: {
                min: 1,
                allowEmpty: true
            },
            globalVideoCount: {
                min: 1,
                max: 50,
                allowEmpty: true
            },
            globalWatchedDays: {
                min: 0,
                allowEmpty: true
            }
        };

        function validateNumericField(name) {
            const rule = NUMERIC_RULES[name];

            if (!rule) {
                return true;
            }

            const el = form.elements[name];
            const raw = readField(name);
            const empty =
                raw === undefined ||
                raw === null ||
                String(raw).trim() === '';

            const fail = (message) => {
                setStatus(
                    'Invalid ' + name + ': ' + message,
                    false
                );

                if (el) {
                    el.style.borderColor = '#ff6b6b';
                }

                return false;
            };

            if (empty) {
                if (rule.allowEmpty) {
                    if (el) {
                        el.style.borderColor = '';
                    }

                    return true;
                }

                return fail('a value is required');
            }

            const value = Number(raw);

            if (!Number.isFinite(value)) {
                return fail('must be a number');
            }

            if (value < rule.min) {
                return fail(
                    'minimum is ' + rule.min
                );
            }

            if (
                rule.max !== undefined &&
                value > rule.max
            ) {
                return fail(
                    'maximum is ' + rule.max
                );
            }

            if (el) {
                el.style.borderColor = '';
            }

            return true;
        }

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

            el.dataset.hasKey = hasKey ? '1' : '0';
            el.dispatchEvent(
                new Event('ytflow-apikey-state')
            );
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

                if (!name) {
                    return;
                }

                if (!validateNumericField(name)) {
                    return;
                }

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
