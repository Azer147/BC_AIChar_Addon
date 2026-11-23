/**
 * Minimal browser-side client for the OpenRouter chat completions API.
 * https://openrouter.ai/docs
 */

const OPENROUTER_CHAT_COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

export interface OpenRouterChatMessage {
    role: "system" | "user" | "assistant" | "tool";
    content?: string | null;
    tool_calls?: any[];
    tool_call_id?: string;
    name?: string;
}

// OpenAI/OpenRouter-style function tool definition - sent as-is in the request body's `tools` field.
export interface OpenRouterTool {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
    };
}

export interface OpenRouterToolCall {
    id: string;
    name: string;
    arguments: any;
}

export interface OpenRouterCompletionResult {
    content?: string;
    toolCalls?: OpenRouterToolCall[];
    rawMessage?: any;
    // Full response body (or a network/HTTP-level error description if the request never got that far),
    // kept verbatim/unparsed for debugging - see AiCharacterModule.getLastRawResponse().
    raw: any;
}

// Fallback parser for DeepSeek DSML tool-call markup that some OpenRouter providers leak into
// `message.content` instead of converting into OpenAI-style `message.tool_calls`.
// Handles fullwidth/ASCII bar variants, single/double quotes, multi-invoke wrappers, and truncated/unclosed tags.
const DSML_BAR = "[｜|│┃∣¦]";
const DSML_MARKER_REGEX = new RegExp(`${DSML_BAR}\\s*DSML\\s*${DSML_BAR}|<\\/?function_calls>|<｜tool[_\\s]calls`, "i");

function extractDsmlToolCalls(text: string): { cleanedText: string; toolCalls: OpenRouterToolCall[] } {
    const toolCalls: OpenRouterToolCall[] = [];
    const invokeRegex = new RegExp(
        `<(?:${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*)?invoke\\s+name=["']([^"']+)["'][^>]*>([\\s\\S]*?)<\\/(?:${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*)?invoke>`,
        "gi"
    );
    const paramRegex = new RegExp(
        `<(?:${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*)?parameter\\s+name=["']([^"']+)["'](?:\\s+string=["'](true|false)["'])?[^>]*>([\\s\\S]*?)<\\/(?:${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*)?parameter>`,
        "gi"
    );

    let callIndex = 0;
    let invokeMatch: RegExpExecArray | null;
    while ((invokeMatch = invokeRegex.exec(text)) !== null) {
        const name = invokeMatch[1].trim();
        const invokeBody = invokeMatch[2];
        const args: Record<string, any> = {};

        paramRegex.lastIndex = 0;
        let paramMatch: RegExpExecArray | null;
        while ((paramMatch = paramRegex.exec(invokeBody)) !== null) {
            const paramName = paramMatch[1].trim();
            const isStringAttr = paramMatch[2];
            const rawVal = paramMatch[3];

            if (isStringAttr === "false") {
                try {
                    args[paramName] = JSON.parse(rawVal.trim());
                } catch {
                    args[paramName] = rawVal.trim();
                }
            } else if (isStringAttr === "true") {
                args[paramName] = rawVal;
            } else {
                const trimmed = rawVal.trim();
                if (/^(\{|\[|true$|false$|null$|-?\d+(\.\d+)?$)/.test(trimmed)) {
                    try {
                        args[paramName] = JSON.parse(trimmed);
                    } catch {
                        args[paramName] = rawVal;
                    }
                } else {
                    args[paramName] = rawVal;
                }
            }
        }

        toolCalls.push({
            id: `dsml_call_${Date.now()}_${callIndex++}`,
            name,
            arguments: args,
        });
    }

    // Strip all invoke blocks first, then outer DSML/function_calls wrappers, then any unclosed/leftover tags.
    const dsmlInvokeStrip = new RegExp(
        `<(?:${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*)?invoke\\b[\\s\\S]*?<\\/(?:${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*)?invoke>`,
        "gi"
    );
    const dsmlWrapperStrip = new RegExp(
        `<${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*(?:(?:function_|tool_)?calls)\\b[^>]*>[\\s\\S]*?<\\/${DSML_BAR}\\s*DSML\\s*${DSML_BAR}\\s*(?:(?:function_|tool_)?calls)>`,
        "gi"
    );
    const dsmlTruncatedStrip = new RegExp(`<${DSML_BAR}\\s*DSML\\s*${DSML_BAR}[\\s\\S]*$`, "gi");
    const dsmlAnyTagStrip = new RegExp(`<\\/?${DSML_BAR}\\s*DSML\\s*${DSML_BAR}[^>]*>|<\\/?function_calls>|<\\/?invoke[^>]*>|<\\/?parameter[^>]*>`, "gi");

    const cleanedText = text
        .replace(dsmlInvokeStrip, "")
        .replace(dsmlWrapperStrip, "")
        .replace(dsmlTruncatedStrip, "")
        .replace(dsmlAnyTagStrip, "")
        .trim();

    return { cleanedText, toolCalls };
}

// Requests a single in-character reply (and/or tool calls, if `tools` is non-empty) from OpenRouter.
// Always returns a result (never undefined) so callers can inspect `raw` for debugging even on failure;
// callers should treat a result with no `content` and no `toolCalls` as "no reply".
export async function requestChatCompletion(apiKey: string, model: string, systemPrompt: string, history: OpenRouterChatMessage[], tools: OpenRouterTool[] = []): Promise<OpenRouterCompletionResult> {
    const messages = [
        { role: "system", content: systemPrompt },
        ...history,
    ];

    const body: Record<string, unknown> = {
        model: model,
        messages: messages,
    };
    if (tools.length > 0) {
        body.tools = tools;
        body.tool_choice = "auto";
    }

    let response: Response;
    try {
        response = await fetch(OPENROUTER_CHAT_COMPLETIONS_URL, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        });
    } catch (e) {
        console.warn("AIChar: OpenRouter request failed to send: ", e);
        return { raw: { error: `Request failed to send: ${e}` } };
    }

    if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        console.warn(`AIChar: OpenRouter request failed (${response.status} ${response.statusText}): ${errorText}`);
        return { raw: { error: `HTTP ${response.status} ${response.statusText}`, body: errorText } };
    }

    const data: any = await response.json().catch(() => undefined);
    if (data === undefined) {
        console.warn("AIChar: OpenRouter response was not valid JSON");
        return { raw: { error: "Response was not valid JSON" } };
    }
    const message = data?.choices?.[0]?.message;

    let rawContent: string | undefined = typeof message?.content === "string" && message.content.trim().length > 0
        ? message.content.trim()
        : undefined;

    let toolCalls: OpenRouterToolCall[] | undefined;
    if (Array.isArray(message?.tool_calls) && message.tool_calls.length > 0) {
        toolCalls = message.tool_calls.map((call: any) => {
            let parsedArguments: any = {};
            try {
                parsedArguments = JSON.parse(call.function?.arguments ?? "{}");
            } catch (e) {
                console.warn("AIChar: OpenRouter tool call had unparseable arguments: ", call, e);
            }
            return { id: call.id, name: call.function?.name, arguments: parsedArguments };
        });
    }

    // Parse & strip any leaked DeepSeek DSML / XML tool-call blocks from `content`.
    if (rawContent && DSML_MARKER_REGEX.test(rawContent)) {
        const dsml = extractDsmlToolCalls(rawContent);
        rawContent = dsml.cleanedText.length > 0 ? dsml.cleanedText : undefined;
        if (dsml.toolCalls.length > 0 && tools.length > 0) {
            toolCalls = [...(toolCalls ?? []), ...dsml.toolCalls];
        }
    }

    const content = rawContent;

    if (content === undefined && (!toolCalls || toolCalls.length === 0)) {
        console.warn("AIChar: OpenRouter response did not contain a reply or tool call: ", data);
    }
    return { content, toolCalls, rawMessage: message, raw: data };
}
