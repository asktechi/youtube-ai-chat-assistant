import Replicate from 'replicate';

const replicate = new Replicate({
  auth: process.env.REPLICATE_API_TOKEN,
});

// Model options - using Stable Diffusion 3.5 which is great for quality and speed
const MODEL = "stability-ai/stable-diffusion-3.5-large";
const MODEL_VERSION = "1.0.0";

export const generateImage = async (prompt, anchorImage = null) => {
  try {
    console.log('Generating image with prompt:', prompt);
    
    const input = {
      prompt: prompt,
      negative_prompt: "blurry, bad quality, distorted, ugly",
      width: 1024,
      height: 1024,
      num_outputs: 1,
      num_inference_steps: 30,
      guidance_scale: 7.5
    };

    // If anchor image is provided, add it as an image prompt
    if (anchorImage) {
      input.image = anchorImage;
    }

    const output = await replicate.run(
      `${MODEL}:${MODEL_VERSION}`,
      { input }
    );

    return {
      success: true,
      imageUrl: output[0], // Replicate returns an array of image URLs
      prompt: prompt
    };
  } catch (error) {
    console.error('Image generation error:', error);
    return {
      success: false,
      error: error.message
    };
  }
};

// Alternative: Use Flux model (also great)
export const generateImageFlux = async (prompt, anchorImage = null) => {
  try {
    const input = {
      prompt: prompt,
      go_fast: true,
      num_outputs: 1,
      aspect_ratio: "1:1",
      output_format: "png"
    };

    if (anchorImage) {
      input.image = anchorImage;
    }

    const output = await replicate.run(
      "black-forest-labs/flux-schnell",
      { input }
    );

    return {
      success: true,
      imageUrl: output[0],
      prompt: prompt
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
};