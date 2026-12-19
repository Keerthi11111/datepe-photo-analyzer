
import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = "gemini-3.5-flash-lite";

const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

// STEP 1.1: Final scoring weights (total = 100)
const weights = {
    faceVisibility: 25,
    lighting: 15,
    framing: 10,
    expression: 10,
    background: 10,
    authenticity: 10,
    sharpness: 20,
};

const requiredFactors = [
    "faceVisibility",
    "lighting",
    "framing",
    "expression",
    "background",
    "authenticity",
    "sharpness",
] as const;

type FactorName = (typeof requiredFactors)[number];

type GeminiAnalysis = {
    assessable: boolean;
    suitable: boolean;
    verdict: string;
    factors: Record<FactorName, number>;
    strengths: string[];
    weaknesses: string[];
    improvements: string[];
    safetyFlags: string[];
    observations: {
        groupPhoto: boolean;
        faceObstructed: boolean;
    };
};

// Retry temporary Gemini API errors.
async function generateWithRetry(
    base64Image: string,
    mimeType: string
) {
    if (!ai) {
        throw new Error("Gemini API key is not configured.");
    }

    const prompt = `
You are a professional dating profile photo quality analyzer.

Analyze the uploaded profile photo for its suitability as a dating app
profile picture.

IMPORTANT FAIRNESS RULES:
- Evaluate photo quality and presentation only.
- Never rate physical attractiveness or beauty.
- Never infer identity, gender, age, race, ethnicity, skin tone,
  religion, or other personal characteristics.
- Do not identify or recognize the person.
- Do not make assumptions about personality or dating success.
- Give practical, respectful and actionable feedback.
- If the photo cannot be assessed properly, set assessable to false.

Evaluate these seven factors. Give each a score from 0 to 10:

1. faceVisibility: Is the face clearly visible?
2. lighting: Is the lighting balanced and sufficient?
3. framing: Is the person positioned and framed appropriately?
4. expression: Is the facial expression natural and is eye contact visible?
5. background: Is the background clean and non-distracting?
6. authenticity: Does the photo appear natural and not excessively edited?
7. sharpness: Is the image clear and sufficiently sharp?

Also consider:
- Blurry or low-resolution photos.
- Sunglasses or objects covering the face.
- Group photos.
- Poor lighting or distracting backgrounds.
- Unnatural filters or excessive editing.
- Cropping and composition.

A suitable profile photo should generally have a clearly visible face,
good lighting, appropriate framing and acceptable image clarity.

Return ONLY valid JSON in this exact structure:

{
  "assessable": true,
  "suitable": true,
  "verdict": "Good profile photo",
  "factors": {
    "faceVisibility": 8,
    "lighting": 8,
    "framing": 8,
    "expression": 8,
    "background": 8,
    "authenticity": 8,
    "sharpness": 8
  },
  "strengths": [
    "The face is clearly visible"
  ],
  "weaknesses": [
    "The background is slightly distracting"
  ],
  "improvements": [
    "Choose a cleaner background"
  ],
  "safetyFlags": [],
  "observations": {
    "groupPhoto": false,
    "faceObstructed": false
  }
}

Rules:
- Every factor must be a number from 0 to 10.
- strengths, weaknesses, improvements and safetyFlags must be arrays of strings.
- groupPhoto and faceObstructed must be booleans.
- If the photo is not assessable, set assessable to false.
- Do not include Markdown or text outside the JSON.
`;

    const maxAttempts = 3;
    const retryableStatuses = [429, 500, 502, 503, 504];

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
            return await ai.models.generateContent({
                model: MODEL,
                contents: [
                    {
                        role: "user",
                        parts: [
                            { text: prompt },
                            {
                                inlineData: {
                                    mimeType,
                                    data: base64Image,
                                },
                            },
                        ],
                    },
                ],
                config: {
                    responseMimeType: "application/json",
                },
            });
        } catch (error: unknown) {
            const apiError = error as {
                status?: number;
                code?: number;
                message?: string;
            };

            const status = Number(apiError.status ?? apiError.code);
            const isRetryable = retryableStatuses.includes(status);

            if (!isRetryable || attempt === maxAttempts - 1) {
                throw error;
            }

            // Wait 1 second, then 2 seconds before retrying.
            const delay = 1000 * Math.pow(2, attempt);

            console.log(
                `Gemini request failed (${status}). Retrying in ${delay}ms...`
            );

            await new Promise((resolve) => setTimeout(resolve, delay));
        }
    }

    throw new Error("Gemini analysis failed after retries.");
}

// Validate Gemini's response before using it.
function validateAnalysis(data: unknown): data is GeminiAnalysis {
    if (!data || typeof data !== "object") {
        return false;
    }

    const result = data as Record<string, unknown>;

    if (
        typeof result.assessable !== "boolean" ||
        typeof result.suitable !== "boolean" ||
        typeof result.verdict !== "string"
    ) {
        return false;
    }

    if (!result.assessable) {
        return true;
    }

    if (
        !result.factors ||
        typeof result.factors !== "object" ||
        !result.observations ||
        typeof result.observations !== "object"
    ) {
        return false;
    }

    const factors = result.factors as Record<string, unknown>;
    const observations = result.observations as Record<string, unknown>;

    for (const factor of requiredFactors) {
        const value = factors[factor];

        if (
            typeof value !== "number" ||
            !Number.isFinite(value) ||
            value < 0 ||
            value > 10
        ) {
            return false;
        }
    }

    if (
        typeof observations.groupPhoto !== "boolean" ||
        typeof observations.faceObstructed !== "boolean"
    ) {
        return false;
    }

    const arrayFields = [
        "strengths",
        "weaknesses",
        "improvements",
        "safetyFlags",
    ];

    for (const field of arrayFields) {
        if (
            !Array.isArray(result[field]) ||
            !(result[field] as unknown[]).every(
                (item) => typeof item === "string"
            )
        ) {
            return false;
        }
    }

    return true;
}

// GET: Check API status.
export async function GET() {
    return NextResponse.json({
        success: true,
        message: "DatePe API is working!",
        geminiKeyConfigured: Boolean(API_KEY),
    });
}

// POST: Analyze uploaded profile photo.
export async function POST(request: NextRequest) {
    try {
        if (!ai) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Gemini API key is missing. Check your .env.local file.",
                },
                { status: 500 }
            );
        }

        // Read uploaded image.
        const formData = await request.formData();
        const image = formData.get("image");

        if (!(image instanceof File)) {
            return NextResponse.json(
                {
                    success: false,
                    message: 'Please upload an image using the field name "image".',
                },
                { status: 400 }
            );
        }

        // Validate image format.
        const allowedTypes = ["image/jpeg", "image/png"];

        if (!allowedTypes.includes(image.type)) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Only JPG and PNG images are supported.",
                },
                { status: 400 }
            );
        }

        // Maximum file size: 5 MB.
        const maxSize = 5 * 1024 * 1024;

        if (image.size > maxSize) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Image size must be less than 5 MB.",
                },
                { status: 400 }
            );
        }

        if (image.size === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "The uploaded image is empty.",
                },
                { status: 400 }
            );
        }

        // Convert image to Base64.
        const imageBuffer = Buffer.from(await image.arrayBuffer());
        const base64Image = imageBuffer.toString("base64");

        // Call Gemini with automatic retries.
        const response = await generateWithRetry(
            base64Image,
            image.type
        );

        const responseText = response.text;

        if (!responseText) {
            throw new Error("Gemini returned an empty response.");
        }

        // Parse Gemini JSON response.
        let analysis: unknown;

        try {
            analysis = JSON.parse(responseText);
        } catch {
            console.error("Invalid Gemini JSON:", responseText);

            return NextResponse.json(
                {
                    success: false,
                    message: "Gemini returned an invalid response. Please try again.",
                },
                { status: 502 }
            );
        }

        // Validate all returned fields and factor scores.
        if (!validateAnalysis(analysis)) {
            console.error("Invalid scoring response from Gemini:", analysis);

            return NextResponse.json(
                {
                    success: false,
                    message: "Invalid scoring response from Gemini. Please try again.",
                },
                { status: 502 }
            );
        }

        // Return an unscored result when the image cannot be assessed.
        if (!analysis.assessable) {
            return NextResponse.json({
                success: true,
                assessable: false,
                suitable: false,
                verdict: analysis.verdict,
                recommendation: "Please upload a clearer individual profile photo.",
                score: null,
                factors: null,
                strengths: [],
                weaknesses: [],
                improvements: [],
                safetyFlags: [],
                observations: {
                    groupPhoto: false,
                    faceObstructed: false,
                },
                message: "The uploaded image cannot be assessed reliably.",
            });
        }

        // Calculate weighted score using our own scoring rules.
        let totalScore = 0;

        for (const factor of requiredFactors) {
            totalScore +=
                analysis.factors[factor] * weights[factor];
        }

        const score = Math.round(
            (totalScore / 100 + Number.EPSILON) * 10
        ) / 10;

        // STEP 1.2: Determine suitability using our own rules.
        const suitable =
            score >= 6 &&
            !analysis.observations.groupPhoto &&
            !analysis.observations.faceObstructed;

        // STEP 1.3: Determine photo quality independently.
        let verdict = "Poor photo quality";

        if (score >= 9) {
            verdict = "Excellent photo quality";
        } else if (score >= 8) {
            verdict = "Very good photo quality";
        } else if (score >= 6) {
            verdict = "Good photo quality";
        } else if (score >= 4) {
            verdict = "Needs improvement";
        }

        // Determine primary profile photo recommendation.
        const recommendation = suitable
            ? "Recommended as a primary profile photo"
            : analysis.observations.groupPhoto
                ? "Not recommended - group photo detected"
                : analysis.observations.faceObstructed
                    ? "Not recommended - face obstruction detected"
                    : "Not recommended as a primary profile photo";

        // Return final analysis.
        return NextResponse.json({
            success: true,
            assessable: true,
            suitable,
            verdict,
            recommendation,
            score,
            factors: analysis.factors,
            weights,
            strengths: analysis.strengths,
            weaknesses: analysis.weaknesses,
            improvements: analysis.improvements,
            safetyFlags: analysis.safetyFlags,
            observations: analysis.observations,
        });

    } catch (error: unknown) {
        const apiError = error as {
            status?: number;
            code?: number;
            message?: string;
        };

        console.error("Profile photo analysis error:", error);

        const status = Number(apiError.status ?? apiError.code);

        if ([429, 500, 502, 503, 504].includes(status)) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "The AI service is temporarily busy. Please wait a few seconds and try again.",
                },
                { status: 503 }
            );
        }

        return NextResponse.json(
            {
                success: false,
                message:
                    apiError.message ||
                    "Something went wrong while analyzing the image.",
            },
            { status: 500 }
        );
    }
}
