//! PlayRide — parte nativa da app do professor (Electron).
//! Corre fora da janela da app (num fio do libuv), por isso o ecrã nunca fica preso.

mod onda;

use napi::bindgen_prelude::*;
use napi::Task;
use napi_derive::napi;

#[napi(object)]
pub struct OndaJs {
    pub pk: Buffer,
    pub gr: Buffer,
    pub fps: u32,
    pub dur: f64,
    pub sr: u32,
}

pub struct TarefaOnda {
    dados: Option<Vec<u8>>,
    ext: String,
    fps: u32,
}

impl Task for TarefaOnda {
    type Output = onda::Onda;
    type JsValue = OndaJs;
    fn compute(&mut self) -> Result<Self::Output> {
        let d = self.dados.take().unwrap_or_default();
        onda::calcula(d, &self.ext, self.fps).map_err(|e| Error::new(Status::GenericFailure, e))
    }
    fn resolve(&mut self, _env: Env, o: Self::Output) -> Result<Self::JsValue> {
        Ok(OndaJs { pk: o.pk.into(), gr: o.gr.into(), fps: o.fps, dur: o.dur, sr: o.sr })
    }
}

/// onda(dados, ext?, fps?) → Promise<{ pk, gr, fps, dur, sr }>
#[napi]
pub fn onda(dados: Buffer, ext: Option<String>, fps: Option<u32>) -> AsyncTask<TarefaOnda> {
    AsyncTask::new(TarefaOnda { dados: Some(dados.to_vec()), ext: ext.unwrap_or_default().to_lowercase(), fps: fps.unwrap_or(500) })
}

/// versão do módulo (para a app saber o que tem)
#[napi]
pub fn versao() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
