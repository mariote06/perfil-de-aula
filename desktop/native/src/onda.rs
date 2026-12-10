//! Onda detalhada de uma música: o mesmo cálculo que `estHi2` faz no browser (perfil-de-aula.html),
//! mas na frequência original do ficheiro e fora da janela da app.
//!
//! Para cada fatia de 1/fps s guarda:
//!  * `pk`: o pico (máximo do |esquerdo| e |direito|), 0–255, normalizado pelo maior pico da música;
//!  * `gr`: os graves (filtro passa-baixo de 1.ª ordem a 150 Hz sobre a média L/R), 0–255, normalizados pelo maior.

use std::io::Cursor;

use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

pub struct Onda {
    pub pk: Vec<u8>,
    pub gr: Vec<u8>,
    pub fps: u32,
    pub dur: f64,
    pub sr: u32,
}

/// Acumula as fatias à medida que as amostras chegam (sem guardar a música descodificada inteira em memória).
struct Acum {
    st: f64,
    kl: f32,
    lp: f32,
    idx: u64,
    fim_fatia: f64,
    m: f32,
    g: f32,
    tp: Vec<f32>,
    tg: Vec<f32>,
}

impl Acum {
    fn new(sr: u32, fps: u32) -> Self {
        let st = sr as f64 / fps as f64;
        Acum { st, kl: (-2.0 * std::f64::consts::PI * 150.0 / sr as f64).exp() as f32, lp: 0.0, idx: 0, fim_fatia: st.floor(), m: 0.0, g: 0.0, tp: Vec::new(), tg: Vec::new() }
    }
    #[inline]
    fn amostra(&mut self, a: f32, b: f32) {
        // igual ao JS: as fatias vão de floor(i·st) a floor((i+1)·st)
        while (self.idx as f64) >= self.fim_fatia {
            self.tp.push(self.m);
            self.tg.push(self.g);
            self.m = 0.0;
            self.g = 0.0;
            let i = self.tp.len() as f64;
            self.fim_fatia = ((i + 1.0) * self.st).floor();
        }
        let x = (a + b) * 0.5;
        let v = a.abs().max(b.abs());
        if v > self.m { self.m = v; }
        self.lp = self.lp * self.kl + x * (1.0 - self.kl);
        let av = self.lp.abs();
        if av > self.g { self.g = av; }
        self.idx += 1;
    }
    fn fecha(self, sr: u32, fps: u32) -> Onda {
        // só fatias completas (como o JS: n = floor(amostras / st))
        let n = ((self.idx as f64) / self.st).floor() as usize;
        let mut tp = self.tp;
        let mut tg = self.tg;
        if tp.len() < n { tp.push(self.m); tg.push(self.g); }
        tp.truncate(n);
        tg.truncate(n);
        let mx = tp.iter().cloned().fold(0.0f32, f32::max);
        let mg = tg.iter().cloned().fold(0.0f32, f32::max);
        let dmx = if mx > 0.0 { mx } else { 1.0 };
        let dmg = if mg > 0.0 { mg } else { 1.0 };
        let pk = tp.iter().map(|v| (v / dmx * 255.0).round().clamp(0.0, 255.0) as u8).collect();
        let gr = tg.iter().map(|v| ((v / dmg).min(1.0) * 255.0).round().clamp(0.0, 255.0) as u8).collect();
        Onda { pk, gr, fps, dur: self.idx as f64 / sr as f64, sr }
    }
}

/// Descodifica `dados` (mp3, wav, flac, m4a/aac, ogg…) e calcula a onda a `fps` pontos por segundo.
/// `ext` é a extensão do ficheiro (ajuda a reconhecer o formato; pode ir vazia).
pub fn calcula(dados: Vec<u8>, ext: &str, fps: u32) -> Result<Onda, String> {
    let fps = fps.clamp(50, 2000);
    let mss = MediaSourceStream::new(Box::new(Cursor::new(dados)), Default::default());
    let mut hint = Hint::new();
    if !ext.is_empty() { hint.with_extension(ext); }
    let probed = symphonia::default::get_probe()
        .format(&hint, mss, &FormatOptions::default(), &MetadataOptions::default())
        .map_err(|e| format!("formato não reconhecido: {e}"))?;
    let mut formato = probed.format;
    let pista = formato
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or("o ficheiro não tem áudio")?
        .clone();
    let sr = pista.codec_params.sample_rate.ok_or("frequência desconhecida")?;
    let mut dec = symphonia::default::get_codecs()
        .make(&pista.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("codec não suportado: {e}"))?;
    let mut ac = Acum::new(sr, fps);
    let mut buf: Option<SampleBuffer<f32>> = None;
    loop {
        let pacote = match formato.next_packet() {
            Ok(p) => p,
            Err(SymError::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(SymError::ResetRequired) => break,
            Err(e) => return Err(format!("erro a ler: {e}")),
        };
        if pacote.track_id() != pista.id { continue; }
        let dec_buf = match dec.decode(&pacote) {
            Ok(d) => d,
            Err(SymError::DecodeError(_)) => continue, // um pacote estragado não pára a música
            Err(e) => return Err(format!("erro a descodificar: {e}")),
        };
        let spec = *dec_buf.spec();
        let nch = spec.channels.count().max(1);
        let b = buf.get_or_insert_with(|| SampleBuffer::<f32>::new(dec_buf.capacity() as u64, spec));
        if b.capacity() < dec_buf.capacity() * nch { *b = SampleBuffer::<f32>::new(dec_buf.capacity() as u64, spec); }
        b.copy_interleaved_ref(dec_buf);
        let s = b.samples();
        if nch == 1 {
            for &x in s { ac.amostra(x, x); }
        } else {
            for fr in s.chunks_exact(nch) { ac.amostra(fr[0], fr[1]); }
        }
    }
    if ac.idx == 0 { return Err("o ficheiro não tem amostras".into()); }
    Ok(ac.fecha(sr, fps))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn wav(sr: u32, seg: f64, f: impl Fn(f64) -> (f32, f32)) -> Vec<u8> {
        let n = (sr as f64 * seg) as usize;
        let mut v = Vec::with_capacity(44 + n * 4);
        let dl = (n * 4) as u32;
        v.extend_from_slice(b"RIFF"); v.extend_from_slice(&(36 + dl).to_le_bytes()); v.extend_from_slice(b"WAVEfmt ");
        v.extend_from_slice(&16u32.to_le_bytes()); v.extend_from_slice(&1u16.to_le_bytes()); v.extend_from_slice(&2u16.to_le_bytes());
        v.extend_from_slice(&sr.to_le_bytes()); v.extend_from_slice(&(sr * 4).to_le_bytes()); v.extend_from_slice(&4u16.to_le_bytes()); v.extend_from_slice(&16u16.to_le_bytes());
        v.extend_from_slice(b"data"); v.extend_from_slice(&dl.to_le_bytes());
        for i in 0..n { let (a, b) = f(i as f64 / sr as f64); v.extend_from_slice(&((a * 32767.0) as i16).to_le_bytes()); v.extend_from_slice(&((b * 32767.0) as i16).to_le_bytes()); }
        v
    }

    #[test]
    fn tamanho_e_duracao() {
        let o = calcula(wav(44100, 10.0, |t| { let s = (t * 440.0 * 6.283).sin() as f32 * 0.5; (s, s) }), "wav", 500).unwrap();
        assert_eq!(o.pk.len(), 5000);
        assert_eq!(o.gr.len(), 5000);
        assert!((o.dur - 10.0).abs() < 0.01);
        assert_eq!(*o.pk.iter().max().unwrap(), 255);
    }

    #[test]
    fn bombo_nos_graves() {
        // bombo de 60 Hz a cada 0,5 s + agudos constantes: os graves sobem só nos bombos
        let o = calcula(wav(44100, 4.0, |t| { let k = if t % 0.5 < 0.08 { (t * 60.0 * 6.283).sin() * 0.8 } else { 0.0 }; let h = (t * 5000.0 * 6.283).sin() * 0.3; let s = (k + h) as f32; (s, s) }), "wav", 500).unwrap();
        let no_bombo = o.gr[10] as i32; // 0,02 s
        let fora = o.gr[150] as i32;    // 0,3 s
        assert!(no_bombo > 150 && fora < 60, "graves {no_bombo} vs {fora}");
    }

    #[test]
    fn silencio_nao_rebenta() {
        let o = calcula(wav(22050, 1.0, |_| (0.0, 0.0)), "wav", 500).unwrap();
        assert!(o.pk.iter().all(|&v| v == 0));
    }

    #[test]
    fn lixo_da_erro() {
        assert!(calcula(vec![1, 2, 3, 4, 5], "", 500).is_err());
    }
}
