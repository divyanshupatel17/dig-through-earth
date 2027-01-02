"""The satellite day starts and ends at the date line, so its clouds do not meet there.
close_seam() blends each side into its mirror image, so both edges carry the same values.
Run directly, it repairs the shipped files: python scripts/seam.py"""
import os
import numpy as np
from scipy.ndimage import gaussian_filter1d

def close_seam(c, degrees=7):
    h, w = c.shape; n = int(w * degrees / 360)
    # A wandering edge, so the blend never shows as a straight line.
    wave = gaussian_filter1d(np.random.default_rng(7).standard_normal(h), h / 60, mode='nearest'); wave /= np.abs(wave).max()
    x = np.clip(np.arange(n)[None, :] / (n * (.72 + .28 * wave[:, None])), 0, 1)
    k = .5 * (1 - x * x * (3 - 2 * x))
    left, right = c[:, :n].copy(), c[:, :-n - 1:-1].copy(); out = c.copy()
    out[:, :n] = left * (1 - k) + right * k
    out[:, :-n - 1:-1] = right * (1 - k) + left * k
    return out

if __name__ == '__main__':
    from PIL import Image
    tex = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tex')
    p = os.path.join(tex, 'sky-4k.webp'); a = np.asarray(Image.open(p).convert('RGB')).astype(float)
    a[..., 0] = close_seam(a[..., 0]); a = Image.fromarray(a.round().clip(0, 255).astype('uint8'))
    a.save(p, 'WEBP', quality=82, method=6); a.resize((2048, 1024), Image.LANCZOS).save(os.path.join(tex, 'sky-2k.webp'), 'WEBP', quality=76, method=6)
