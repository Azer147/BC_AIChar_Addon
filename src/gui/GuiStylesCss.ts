export const uiStyles = `
    :root {
        --aichar-bg-base: #1a1a1a;
        --aichar-bg-panel: #2a2a2a;
        --aichar-bg-card: #333333;
        --aichar-bg-input: #222222;
        --aichar-border: #444444;
        --aichar-text: white;
        --aichar-text-secondary: #cccccc;
        --aichar-text-muted: #aaaaaa;
        --aichar-primary: #2196F3;
        --aichar-primary-hover: #1e88e5;
        --aichar-success: #4CAF50;
        --aichar-warn: #FFC107;
        --aichar-danger: #F44336;
    }

    /* Layout Components */
    .aichar-overlay-container {
        display: flex; flex-direction: column;
        width: min(95vw, 1100px);
        height: min(80vh, 800px);
        background: var(--aichar-bg-base); color: var(--aichar-text);
        border: 2px solid var(--aichar-border); border-radius: 0.6em;
        z-index: 2000; position: absolute;
        top: 50%; left: 50%; transform: translate(-50%, -50%);
        font-family: sans-serif; overflow: hidden;
        scrollbar-color: #444444 rgb(0, 0, 0, 0);
        font-size: clamp(6px, 1.6vmin, 1.3em);
    }

    .aichar-title-bar {
        display: flex; justify-content: space-between; align-items: center;
        padding: 0.9em 1.1em; background: var(--aichar-bg-input);
        border-bottom: 1px solid var(--aichar-bg-card);
    }

    .aichar-body-wrapper { display: flex; flex: 1; overflow: hidden; }

    .aichar-sidebar {
        width: min(15vw, 200px); background: #252525; border-right: 1px solid var(--aichar-bg-card);
        display: flex; flex-direction: column;
        overflow-y: auto;
    }

    .aichar-content-area {
        flex: 1;
        display: flex;
        flex-direction: column;
        padding: 1.2em;
        gap: 0.9em;
        overflow-y: auto;
    }

    /* Panels & Cards */
    .aichar-panel { background: var(--aichar-bg-panel); padding: 0.9em; border-radius: 0.4em; }
    .aichar-task-card {
        background: var(--aichar-bg-card);
        padding: 0.9em;
        padding-left: 0.5em; // To make place for expanding icon
        //margin-bottom: 0.9em;
        border-radius: 0.4em; display: flex; justify-content: space-between; align-items: center;
    }

    .aichar-task-card-expended-content {
        display: flex;
        flex-direction: column;
        gap: 0.9em;
        padding-top: 0.5em;
        border-top: 1px solid var(--aichar-border);
    }

    /* Buttons */
    .aichar-close-btn {
        background: none; border: none; color: var(--aichar-text-muted);
        font-size: 1.2em; cursor: pointer;
    }

    .aichar-nav-btn {
        background: transparent; color: var(--aichar-text-muted); border: none;
        padding: 0.8em 1em; text-align: left; cursor: pointer;
        border-left: 4px solid transparent; outline: none;
        font-size: 1em; transition: background 0.2s, color 0.2s;
    }
    .aichar-nav-btn:hover { background: var(--aichar-bg-card); }
    .aichar-nav-btn.active {
        background: var(--aichar-bg-card); color: var(--aichar-text);
        border-left-color: var(--aichar-primary);
    }

    .aichar-action-btn {
        padding: 0.6em;
        background: #555; color: var(--aichar-text);
        border: none; border-radius: 0.5em;
        cursor: pointer;
        transition: background 0.2s;
        font-size: 0.9em;
    }
    .aichar-action-btn:hover { background: #666; }

    .aichar-main-btn {
        padding: 0.7em; background: var(--aichar-primary); color: var(--aichar-text);
        border: none; border-radius: 0.4em; cursor: pointer;
        font-weight: bold; transition: background 0.2s;
    }
    .aichar-main-btn:hover { background: var(--aichar-primary-hover); }
    .aichar-main-btn.success { background: var(--aichar-success); }
    .aichar-main-btn.failed { background: var(--aichar-danger); }

    /* Forms */
    .aichar-form-group { display: flex; flex-direction: column; gap: 0.3em; }
    .aichar-form-label { font-size: 0.9em; color: var(--aichar-text-secondary); }
    .aichar-form-input {
        padding: 0.3em 0.4em;
        background: var(--aichar-bg-input); color: var(--aichar-text);
        border: 1px solid var(--aichar-border); border-radius: 0.3em;
    }
    textarea.aichar-form-input {
        font-family: inherit;
        resize: vertical;
    }
    .aichar-dynamic-fields {
        display: flex; flex-direction: column; gap: 0.9em; padding: 0.9em;
        background: var(--aichar-bg-card); border-radius: 0.4em; border: 1px dashed #555;
    }

    /* Progress Bars */
    .aichar-progress-bg {
        //flex: 1;
        width: 100%;
        height: 0.5em;
        background: #555;
        border-radius: 0.2em;
        overflow: hidden;
    }
    .aichar-progress-fill { height: 100%; background: var(--aichar-primary); }
    .aichar-progress-fill.danger { background: var(--aichar-danger); }

    .aichar-content-title {
        //margin: 0 0 1.2em 0;
        border-bottom: 1px solid #444;
        padding-bottom: 0.5em;
        padding-top: 0.5em;
    }

    /* Custom Checkbox */
    .aichar-checkbox-label {
        display: flex;
        align-items: center;
        gap: 0.5em;
        cursor: pointer;
        color: var(--aichar-text-secondary);
        font-size: 0.9em;
    }

    .aichar-form-checkbox {
        /* Override native style */
        appearance: none;
        -webkit-appearance: none;

        width: 1.2em;
        height: 1.2em;
        margin: 0;
        background: var(--aichar-bg-input);
        border: 1px solid var(--aichar-border);
        border-radius: 0.2em;
        cursor: pointer;
        position: relative;
        transition: background 0.2s, border-color 0.2s;
    }

    .aichar-form-checkbox:checked {
        background: var(--aichar-primary);
        border-color: var(--aichar-primary);
    }

    .aichar-form-checkbox:checked::after {
        content: '';
        position: absolute;
        left: 0.3em;
        top: 0.1em;
        width: 0.3em;
        height: 0.5em;
        border: solid white;
        border-width: 0 2px 2px 0;
        transform: rotate(45deg);
    }


    /* Help Section (Collapsible) */
    .aichar-info-section {
        background: var(--aichar-bg-input);
        border: 1px solid var(--aichar-border);
        border-radius: 0.4em;
        overflow: hidden;
    }

    .aichar-info-section.is-warning {
        color: var(--aichar-warn);
        border-color: var(--aichar-warn);
    }
    .aichar-info-section.is-error {
        color: var(--aichar-danger);
        border-color: var(--aichar-danger);
    }

    .aichar-info-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 0.4em 0.5em;
        font-size: 0.9em;
        color: var(--aichar-text-secondary);
        cursor: pointer;
        user-select: none;
        transition: background 0.2s;
    }

    .aichar-info-header:hover {
        background: var(--aichar-bg-card);
    }

    .aichar-info-arrow {
        transition: transform 0.3s ease;
        font-size: 0.8em;
        color: var(--aichar-text-muted);
    }

    .aichar-info-content {
        padding: 0.9em;
        border-top: 1px solid var(--aichar-border);
        font-size: 0.85em;
        color: var(--aichar-text-muted);
        line-height: 1.4;
        background: var(--aichar-bg-base);
    }


    /* Dialogs / Alerts */
    .aichar-dialog-backdrop {
        position: absolute; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(0, 0, 0, 0.75); backdrop-filter: blur(2px);
        display: flex; justify-content: center; align-items: center;
        z-index: 3000;
    }

    .aichar-dialog-box {
        background: var(--aichar-bg-panel); border: 1px solid var(--aichar-border);
        border-radius: 0.5em; padding: 1.2em; width: 28em; max-width: 90%;
        display: flex; flex-direction: column; gap: 0.9em;
        box-shadow: 0 0.5em 1.5em rgba(0,0,0,0.5);
    }

    .aichar-dialog-title {
        margin: 0; font-size: 1.2em; color: var(--aichar-text);
        border-bottom: 1px solid var(--aichar-bg-card); padding-bottom: 0.5em;
    }

    .aichar-dialog-text {
        font-size: 0.9em; color: var(--aichar-text-muted);
        line-height: 1.5; margin: 0;
    }

    .aichar-dialog-buttons {
        display: flex; justify-content: flex-end; gap: 0.5em; margin-top: 0.3em;
    }


    /* Feature Toggle Cards */
    .aichar-feature-card {
        background: var(--aichar-bg-panel);
        border-radius: 0.4em;
        padding: 0.9em;
        display: flex;
        flex-direction: column;
        gap: 0.9em;
        border-left: 4px solid #555; /* Default disabled border */
        transition: border-color 0.3s;
    }

    .aichar-feature-card.is-enabled {
        border-left-color: var(--aichar-primary);
    }

    .aichar-feature-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
    }

    .aichar-feature-status {
        font-size: 0.85em;
        font-weight: bold;
        text-transform: uppercase;
        color: var(--aichar-text-muted);
        transition: color 0.3s;
    }

    .aichar-feature-card.is-enabled .aichar-feature-status {
        color: var(--aichar-primary);
    }

    .aichar-feature-content {
        display: flex;
        flex-direction: column;
        gap: 0.9em;
        padding-top: 0.9em;
        border-top: 1px solid var(--aichar-bg-card);
    }

    /* Field Tooltips */
    .aichar-tooltip {
        position: relative;
        display: inline-flex;
        //align-items: center;
        //justify-content: center;
        margin-left: 0.3em;
        vertical-align: bottom;
        user-select: none;
    }

    .aichar-tooltip svg {
        width: 1.2em;
        height: 1.2em;
        flex-shrink: 0;
        color: var(--aichar-text-muted, #888);
    }

    .aichar-tooltip-text {
        display: none;
        width: max-content;
        max-width: 28em;
        background-color: var(--aichar-bg-input, #222);
        color: var(--aichar-text, #fff);
        border: 1px solid var(--aichar-bg-card, #444);
        text-align: left;
        border-radius: 0.4em;
        padding: 0.6em 0.8em;
        position: absolute;
        bottom: 125%;
        opacity: 0;
        transition: opacity 0.2s;
        font-weight: normal;
        font-size: 0.9em;
        pointer-events: none;
        box-shadow: 0 4px 0.4em rgba(0,0,0,0.3);
    }

    .aichar-tooltip:hover .aichar-tooltip-text,
    .aichar-tooltip-text.visible {
        display: block;
        opacity: 1;
    }

    /* Hue Slider For Outfit Colors */
    .aichar-hue-slider {
        -webkit-appearance: none; /* Removes default webkit styles */
        appearance: none;
        width: 100%;
        height: 0.7em;
        border-radius: 0.4em;
        /* The magic 0-360 hue gradient */
        background: linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
        outline: none;
        margin: 0.5em 0;
    }

    /* Style the draggable handle */
    .aichar-hue-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 1.2em;
        height: 1.2em;
        border-radius: 50%;
        background: #ffffff;
        border: 2px solid #333333;
        cursor: pointer;
        box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    }

    .aichar-hue-slider::-moz-range-thumb {
        width: 1.2em;
        height: 1.2em;
        border-radius: 50%;
        background: #ffffff;
        border: 2px solid #333333;
        cursor: pointer;
        box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    }
`;