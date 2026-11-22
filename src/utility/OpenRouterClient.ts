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

    const content: string | undefined = typeof message?.content === "string" && message.content.trim().length > 0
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

    if (content === undefined && (!toolCalls || toolCalls.length === 0)) {
        console.warn("AIChar: OpenRouter response did not contain a reply or tool call: ", data);
    }
    return { content, toolCalls, rawMessage: message, raw: data };
}
