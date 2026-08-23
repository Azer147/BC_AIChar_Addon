/**
 * Minimal browser-side client for the OpenRouter chat completions API.
 * https://openrouter.ai/docs
 */

const OPENROUTER_CHAT_COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

export interface OpenRouterChatMessage {
    role: "user" | "assistant";
    content: string;
}

// Requests a single in-character reply from OpenRouter.
// Returns undefined (and logs a warning) on any request/parsing failure - callers should treat that as "no reply".
export async function requestChatCompletion(apiKey: string, model: string, systemPrompt: string, history: OpenRouterChatMessage[]): Promise<string | undefined> {
    const messages = [
        { role: "system", content: systemPrompt },
        ...history,
    ];

    let response: Response;
    try {
        response = await fetch(OPENROUTER_CHAT_COMPLETIONS_URL, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                model: model,
                messages: messages,
            }),
        });
    } catch (e) {
        console.warn("AIChar: OpenRouter request failed to send: ", e);
        return undefined;
    }

    if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        console.warn(`AIChar: OpenRouter request failed (${response.status} ${response.statusText}): ${errorText}`);
        return undefined;
    }

    const data: any = await response.json().catch(() => undefined);
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || reply.trim().length === 0) {
        console.warn("AIChar: OpenRouter response did not contain a reply: ", data);
        return undefined;
    }
    return reply.trim();
}
